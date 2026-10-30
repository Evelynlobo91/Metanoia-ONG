import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export const ACOES_AUDITORIA = ['leitura', 'criacao', 'atualizacao', 'exclusao'] as const;

export class FiltroAuditoriaDto {
  @IsOptional()
  @IsString()
  recurso?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'recursoId inválido' })
  recursoId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'usuarioId inválido' })
  usuarioId?: string;

  @IsOptional()
  @IsIn(ACOES_AUDITORIA, { message: 'Ação de auditoria inválida' })
  acao?: (typeof ACOES_AUDITORIA)[number];

  @IsOptional()
  @IsDateString({}, { message: 'Data inicial inválida' })
  inicio?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data final inválida' })
  fim?: string;

  /** Paginação por cursor: devolve só entradas com id menor que este (as mais antigas que a última página vista). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  antesDe?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;
}
