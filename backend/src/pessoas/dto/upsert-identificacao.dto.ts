import { IsOptional, IsString } from 'class-validator';

export class UpsertIdentificacaoDto {
  @IsOptional() @IsString() nomeReal?: string;
  @IsOptional() @IsString() cpf?: string;
  @IsOptional() @IsString() endereco?: string;
  @IsOptional() @IsString() telefone?: string;
  @IsOptional() @IsString() dataNascimento?: string;
}
