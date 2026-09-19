import { IsDateString, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';

/** Nunca permite trocar `tipo` depois de criada — a validação condicional (valor x descrição) é só na criação; para mudar o tipo, registrar de novo. */
export class AtualizarDoacaoDto {
  @IsOptional()
  @IsNumber({}, { message: 'Valor inválido' })
  @Min(0.01, { message: 'O valor doado deve ser maior que zero' })
  valor?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  descricao?: string;

  @IsOptional()
  @IsString()
  doadorNome?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data da doação inválida' })
  dataDoacao?: string;

  @IsOptional()
  @IsString()
  observacoes?: string;
}
