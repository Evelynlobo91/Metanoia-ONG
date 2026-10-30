import { Controller, Get, Header, Param } from '@nestjs/common';
import { ConfiguracoesService } from './configuracoes.service';

// Rota pública (#39/#40): o frontend em `<slug>.metanoia.app` busca aqui o
// nome e o logo da ONG para montar a tela de login antes de qualquer sessão.
// Prefixo próprio (`/marca`) em vez de `/organizacoes/...`: assim um slug
// nunca colide com as rotas `/organizacoes/:id/logo|capa`.
@Controller('marca')
export class MarcaPublicaController {
  constructor(private readonly configuracoesService: ConfiguracoesService) {}

  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=300')
  async obterPorSlug(@Param('slug') slug: string) {
    return this.configuracoesService.obterMarcaPorSlug(slug);
  }
}
