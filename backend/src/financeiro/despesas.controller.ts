import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AtualizarDespesaDto } from './dto/atualizar-despesa.dto';
import { CriarDespesaDto } from './dto/criar-despesa.dto';
import { FiltroPeriodoDto } from './dto/filtro-periodo.dto';
import { DespesasService } from './despesas.service';

@Controller('financeiro/despesas')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordenacao_administracao', 'financeiro_doacoes')
export class DespesasController {
  constructor(private readonly despesasService: DespesasService) {}

  @Get()
  async listar(@Req() request: any, @Query() filtro: FiltroPeriodoDto) {
    return this.despesasService.listar(request.user, filtro);
  }

  @Post()
  async criar(@Req() request: any, @Body() dto: CriarDespesaDto) {
    return this.despesasService.criar(request.user, dto);
  }

  @Patch(':id')
  async atualizar(@Req() request: any, @Param('id') id: string, @Body() dto: AtualizarDespesaDto) {
    return this.despesasService.atualizar(request.user, id, dto);
  }

  @Delete(':id')
  async remover(@Req() request: any, @Param('id') id: string) {
    return this.despesasService.remover(request.user, id);
  }
}
