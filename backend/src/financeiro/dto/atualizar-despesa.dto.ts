import { IsDateString, IsIn, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { CATEGORIAS_DESPESA } from './criar-despesa.dto';

export class AtualizarDespesaDto {
  @IsOptional()
  @IsIn(CATEGORIAS_DESPESA, { message: 'Categoria deve ser "fixa" ou "variavel"' })
  categoria?: (typeof CATEGORIAS_DESPESA)[number];

  @IsOptional()
  @IsString()
  @MinLength(1)
  descricao?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Valor inválido' })
  @Min(0.01, { message: 'O valor da despesa deve ser maior que zero' })
  valor?: number;

  @IsOptional()
  @IsDateString({}, { message: 'Data da despesa inválida' })
  dataDespesa?: string;

  @IsOptional()
  @IsString()
  observacoes?: string;
}
