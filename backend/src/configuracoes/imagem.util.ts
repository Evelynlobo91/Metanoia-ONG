import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

const FORMATOS_ACEITOS = new Set(['png', 'jpeg', 'webp']);

export interface ImagemProcessada {
  dados: Buffer;
  tipoMime: string;
}

/**
 * Nunca confia no Content-Type declarado pelo cliente (um executável
 * renomeado para .png chegaria aqui com esse header) — quem decide se é
 * mesmo uma imagem é o `sharp` tentando decodificar os bytes de verdade.
 * SVG nunca é aceito (não tem "formato" reconhecido pelo libvips como
 * imagem raster) — evita todo o problema de sanitizar SVG com script
 * embutido simplesmente não suportando o formato (#38).
 *
 * `.toBuffer()` sem `.withMetadata()` já descarta EXIF/geolocalização de
 * propósito — é o comportamento padrão do sharp, não precisa de um passo
 * extra de "remover metadados".
 */
export async function reprocessarImagem(buffer: Buffer, larguraMaxima: number): Promise<ImagemProcessada> {
  const formato = await sharp(buffer)
    .metadata()
    .then((metadata) => metadata.format)
    .catch(() => {
      throw new BadRequestException('Arquivo não é uma imagem válida');
    });

  if (!formato || !FORMATOS_ACEITOS.has(formato)) {
    throw new BadRequestException('Formato de imagem não suportado — envie PNG, JPEG ou WebP');
  }

  const dados = await sharp(buffer)
    .rotate() // aplica a orientação gravada no EXIF antes de descartá-lo, evitando imagem "deitada"
    .resize({ width: larguraMaxima, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  return { dados, tipoMime: 'image/webp' };
}
