import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuditoriaService } from './auditoria.service';
import { FiltroAuditoriaDto } from './dto/filtro-auditoria.dto';

// #24: consulta de auditoria só para a Coordenação/Administração da própria
// organização. Não há rota de escrita: escrita é por trigger (0014) e leitura
// via registrarLeitura().
@Controller('auditoria')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordenacao_administracao')
export class AuditoriaController {
  constructor(private readonly auditoriaService: AuditoriaService) {}

  @Get()
  async consultar(@Req() request: any, @Query() filtro: FiltroAuditoriaDto) {
    return this.auditoriaService.consultar(request.user, filtro);
  }
}
