import { IsOptional, IsString } from 'class-validator';

export class UpsertIdentificacaoDto {
  @IsOptional() @IsString({ message: 'Nome real deve ser texto' }) nomeReal?: string;
  @IsOptional() @IsString({ message: 'CPF deve ser texto' }) cpf?: string;
  @IsOptional() @IsString({ message: 'Endereço deve ser texto' }) endereco?: string;
  @IsOptional() @IsString({ message: 'Telefone deve ser texto' }) telefone?: string;
  @IsOptional() @IsString({ message: 'Data de nascimento deve ser texto' }) dataNascimento?: string;
}
