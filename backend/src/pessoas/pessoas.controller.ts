import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PessoasService } from './pessoas.service';

@Controller('pessoas')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PessoasController {
  constructor(private readonly pessoasService: PessoasService) {}

  // Financeiro/Doações não está nesta lista — a rota nega antes de qualquer
  // query (ver #8). Platform Admin também não está — não tem acesso de
  // rotina a fichas de atendimento de nenhuma organização (ver ADR 0001).
  @Get()
  @Roles('coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao')
  async listar(@Req() request: any) {
    return this.pessoasService.listar(request.user);
  }

  // Só quem pode ver identificação (ver matriz em /docs/modelo-dados.md) —
  // voluntária e financeiro nunca alcançam nem o guard nem o RLS aqui.
  @Get(':id/identificacao')
  @Roles('coordenacao_administracao', 'equipe_tecnica')
  async identificacao(@Req() request: any, @Param('id') id: string) {
    return this.pessoasService.identificacao(request.user, id);
  }
}
