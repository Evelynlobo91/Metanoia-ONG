import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AtualizarDoacaoDto } from './dto/atualizar-doacao.dto';
import { CriarDoacaoDto } from './dto/criar-doacao.dto';
import { FiltroPeriodoDto } from './dto/filtro-periodo.dto';
import { DoacoesService } from './doacoes.service';

// #15: restrito a Coordenação/Administração e Financeiro/Doações — equipe
// técnica e voluntária de plantão não precisam de dado financeiro para
// atendimento direto, mesma lógica (invertida) de financeiro não acessar
// pessoa_atendida (#8).
@Controller('financeiro/doacoes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordenacao_administracao', 'financeiro_doacoes')
export class DoacoesController {
  constructor(private readonly doacoesService: DoacoesService) {}

  @Get()
  async listar(@Req() request: any, @Query() filtro: FiltroPeriodoDto) {
    return this.doacoesService.listar(request.user, filtro);
  }

  @Post()
  async criar(@Req() request: any, @Body() dto: CriarDoacaoDto) {
    return this.doacoesService.criar(request.user, dto);
  }

  @Patch(':id')
  async atualizar(@Req() request: any, @Param('id') id: string, @Body() dto: AtualizarDoacaoDto) {
    return this.doacoesService.atualizar(request.user, id, dto);
  }

  @Delete(':id')
  async remover(@Req() request: any, @Param('id') id: string) {
    return this.doacoesService.remover(request.user, id);
  }
}
