import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export const TIPOS_ATENDIMENTO = ['psicologia', 'juridico', 'social', 'outro'] as const;

export class CriarAtendimentoDto {
  @IsUUID(undefined, { message: 'Selecione uma pessoa válida' })
  pessoaId!: string;

  @IsIn(TIPOS_ATENDIMENTO, { message: 'Tipo de atendimento inválido' })
  tipo!: (typeof TIPOS_ATENDIMENTO)[number];

  @IsDateString({}, { message: 'Data/hora do atendimento inválida' })
  dataHora!: string;

  @IsString()
  @MinLength(1, { message: 'Informe o nome da profissional responsável pelo atendimento' })
  profissionalNome!: string;

  @IsOptional()
  @IsString()
  observacoes?: string;
}
