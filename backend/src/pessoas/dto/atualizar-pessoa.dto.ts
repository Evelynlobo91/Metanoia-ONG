import { IsIn, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class AtualizarPessoaDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  codinome?: string;

  @IsOptional()
  @IsIn(['ativo', 'desligado'])
  status?: string;

  @IsOptional()
  @IsUUID()
  vagaId?: string;
}
