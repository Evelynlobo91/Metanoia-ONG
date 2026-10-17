import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class FiltroAtendimentoDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'pessoaId inválido' })
  pessoaId?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data inicial inválida' })
  inicio?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data final inválida' })
  fim?: string;
}
