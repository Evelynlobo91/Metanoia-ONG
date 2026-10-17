import { IsDateString, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { TIPOS_ATENDIMENTO } from './criar-atendimento.dto';

/** Sem `status` aqui de propósito — cancelamento é sempre via POST /atendimentos/:id/cancelar, nunca um PATCH livre. */
export class AtualizarAtendimentoDto {
  @IsOptional()
  @IsIn(TIPOS_ATENDIMENTO, { message: 'Tipo de atendimento inválido' })
  tipo?: (typeof TIPOS_ATENDIMENTO)[number];

  @IsOptional()
  @IsDateString({}, { message: 'Data/hora do atendimento inválida' })
  dataHora?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  profissionalNome?: string;

  @IsOptional()
  @IsString()
  observacoes?: string;
}
