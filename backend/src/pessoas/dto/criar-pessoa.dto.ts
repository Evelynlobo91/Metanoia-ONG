import { IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class CriarPessoaDto {
  @IsString()
  @MinLength(1, { message: 'Informe um codinome' })
  codinome!: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'Selecione uma vaga válida' })
  vagaId?: string;
}
