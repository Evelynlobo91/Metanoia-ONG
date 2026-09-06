import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CriarVagaDto } from './dto/criar-vaga.dto';
import { OcuparVagaDto } from './dto/ocupar-vaga.dto';
import { VagasService } from './vagas.service';

@Controller('vagas')
@UseGuards(JwtAuthGuard, RolesGuard)
export class VagasController {
  constructor(private readonly vagasService: VagasService) {}

  // Cadastrar um novo leito/vaga é decisão sobre o espaço físico —
  // Coordenação/Administração (ver migration 0006).
  @Post()
  @Roles('coordenacao_administracao')
  async criar(@Req() request: any, @Body() dto: CriarVagaDto) {
    return this.vagasService.criar(request.user, dto);
  }

  // Financeiro/Doações não está nesta lista — vagas não são módulo dele.
  // Platform Admin também não — sem acesso de rotina a dado operacional.
  @Get()
  @Roles('coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao')
  async listar(@Req() request: any) {
    return this.vagasService.listar(request.user);
  }

  // Ocupar/liberar é sempre Coordenação/Equipe técnica — mesmo escopo de
  // escrita de pessoa_atendida (#9), já que as duas tabelas mudam juntas.
  // Voluntária só visualiza o mapa (ver critério de aceite de #10).
  @Post(':id/ocupar')
  @Roles('coordenacao_administracao', 'equipe_tecnica')
  async ocupar(@Req() request: any, @Param('id') id: string, @Body() dto: OcuparVagaDto) {
    return this.vagasService.ocupar(request.user, id, dto);
  }

  @Post(':id/liberar')
  @Roles('coordenacao_administracao', 'equipe_tecnica')
  async liberar(@Req() request: any, @Param('id') id: string) {
    return this.vagasService.liberar(request.user, id);
  }
}
