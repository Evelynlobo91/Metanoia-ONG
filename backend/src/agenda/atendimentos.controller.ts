import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AtendimentosService } from './atendimentos.service';
import { AtualizarAtendimentoDto } from './dto/atualizar-atendimento.dto';
import { CriarAtendimentoDto } from './dto/criar-atendimento.dto';
import { FiltroAtendimentoDto } from './dto/filtro-atendimento.dto';

// #16: Coordenação vê/gerencia toda a agenda da organização; equipe técnica
// só pessoas sob sua responsabilidade (RLS, migration 0013). Voluntária e
// financeiro nem chegam ao guard — atendimento clínico/jurídico não é do
// escopo desses perfis.
@Controller('atendimentos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordenacao_administracao', 'equipe_tecnica')
export class AtendimentosController {
  constructor(private readonly atendimentosService: AtendimentosService) {}

  @Get()
  async listar(@Req() request: any, @Query() filtro: FiltroAtendimentoDto) {
    return this.atendimentosService.listar(request.user, filtro);
  }

  @Get(':id')
  async buscar(@Req() request: any, @Param('id') id: string) {
    return this.atendimentosService.buscar(request.user, id);
  }

  @Post()
  async criar(@Req() request: any, @Body() dto: CriarAtendimentoDto) {
    return this.atendimentosService.criar(request.user, dto);
  }

  @Patch(':id')
  async atualizar(@Req() request: any, @Param('id') id: string, @Body() dto: AtualizarAtendimentoDto) {
    return this.atendimentosService.atualizar(request.user, id, dto);
  }

  @Post(':id/cancelar')
  async cancelar(@Req() request: any, @Param('id') id: string) {
    return this.atendimentosService.cancelar(request.user, id);
  }
}
