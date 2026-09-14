import { IsIn, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class AtualizarPessoaDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Informe um codinome' })
  codinome?: string;

  @IsOptional()
  @IsIn(['ativo', 'desligado'], { message: 'Status deve ser "ativo" ou "desligado"' })
  status?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Selecione uma vaga válida' })
  vagaId?: string;
}
