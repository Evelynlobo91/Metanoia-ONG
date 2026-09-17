import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ConfiguracoesService } from './configuracoes.service';
import { AtualizarOrganizacaoDto } from './dto/atualizar-organizacao.dto';

const TAMANHO_MAXIMO_LOGO = 2 * 1024 * 1024; // 2MB
const TAMANHO_MAXIMO_CAPA = 5 * 1024 * 1024; // 5MB
const MIME_ACEITOS = new Set(['image/png', 'image/jpeg', 'image/webp']);

function filtroDeImagem(_req: unknown, arquivo: Express.Multer.File, callback: (erro: Error | null, aceitar: boolean) => void) {
  callback(null, MIME_ACEITOS.has(arquivo.mimetype));
}

// Configurações institucionais (#38): nome/logo/capa por organização. As
// rotas de escrita ficam sob o mesmo prefixo `organizacoes` de #40
// (OnboardingController), mas em paths que não colidem — controller separado
// porque a responsabilidade é outra (marca da organização, não onboarding).
@Controller('organizacoes')
export class ConfiguracoesController {
  constructor(private readonly configuracoesService: ConfiguracoesService) {}

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao', 'financeiro_doacoes')
  async obterConfiguracao(@Req() request: any, @Param('id') id: string) {
    return this.configuracoesService.obterConfiguracao(request.user, id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao')
  async atualizarNome(@Req() request: any, @Param('id') id: string, @Body() dto: AtualizarOrganizacaoDto) {
    return this.configuracoesService.atualizarNome(request.user, id, dto);
  }

  @Post(':id/logo')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao')
  @UseInterceptors(FileInterceptor('arquivo', { storage: memoryStorage(), limits: { fileSize: TAMANHO_MAXIMO_LOGO }, fileFilter: filtroDeImagem }))
  async enviarLogo(@Req() request: any, @Param('id') id: string, @UploadedFile() arquivo?: Express.Multer.File) {
    if (!arquivo) throw new BadRequestException('Envie uma imagem PNG, JPEG ou WebP de até 2MB no campo "arquivo"');
    return this.configuracoesService.atualizarImagem(request.user, id, 'logo', arquivo.buffer);
  }

  @Delete(':id/logo')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao')
  async removerLogo(@Req() request: any, @Param('id') id: string) {
    return this.configuracoesService.removerImagem(request.user, id, 'logo');
  }

  @Post(':id/capa')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao')
  @UseInterceptors(FileInterceptor('arquivo', { storage: memoryStorage(), limits: { fileSize: TAMANHO_MAXIMO_CAPA }, fileFilter: filtroDeImagem }))
  async enviarCapa(@Req() request: any, @Param('id') id: string, @UploadedFile() arquivo?: Express.Multer.File) {
    if (!arquivo) throw new BadRequestException('Envie uma imagem PNG, JPEG ou WebP de até 5MB no campo "arquivo"');
    return this.configuracoesService.atualizarImagem(request.user, id, 'capa', arquivo.buffer);
  }

  @Delete(':id/capa')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao')
  async removerCapa(@Req() request: any, @Param('id') id: string) {
    return this.configuracoesService.removerImagem(request.user, id, 'capa');
  }

  // Rotas públicas — de propósito sem JwtAuthGuard: precisam funcionar antes
  // do login (cabeçalho/tela de login, ver #39). Servem só os bytes já
  // reprocessados via uma função SECURITY DEFINER estreita (0011), nunca a
  // linha inteira de `organizacao`.
  @Get(':id/logo')
  @Header('Content-Type', 'image/webp')
  @Header('Cache-Control', 'public, max-age=300')
  async obterLogo(@Param('id') id: string): Promise<StreamableFile> {
    const { dados } = await this.configuracoesService.obterImagemPublica(id, 'logo');
    return new StreamableFile(dados);
  }

  @Get(':id/capa')
  @Header('Content-Type', 'image/webp')
  @Header('Cache-Control', 'public, max-age=300')
  async obterCapa(@Param('id') id: string): Promise<StreamableFile> {
    const { dados } = await this.configuracoesService.obterImagemPublica(id, 'capa');
    return new StreamableFile(dados);
  }
}
