import { Controller, Get, Query, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { FiltroPeriodoDto } from './dto/filtro-periodo.dto';
import { RelatorioService } from './relatorio.service';

/** Prestação de contas exportável (#15) — CSV e PDF, mesmo filtro de período das listagens. */
@Controller('financeiro/relatorio')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordenacao_administracao', 'financeiro_doacoes')
export class RelatorioController {
  constructor(private readonly relatorioService: RelatorioService) {}

  @Get('csv')
  async csv(@Req() request: any, @Query() filtro: FiltroPeriodoDto, @Res({ passthrough: true }) res: Response) {
    const conteudo = await this.relatorioService.gerarCsv(request.user, filtro);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="prestacao-de-contas.csv"');
    return conteudo;
  }

  @Get('pdf')
  async pdf(@Req() request: any, @Query() filtro: FiltroPeriodoDto): Promise<StreamableFile> {
    const buffer = await this.relatorioService.gerarPdf(request.user, filtro);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: 'attachment; filename="prestacao-de-contas.pdf"',
    });
  }
}
