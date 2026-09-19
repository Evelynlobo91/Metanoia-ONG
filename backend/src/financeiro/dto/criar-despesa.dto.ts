import { IsDateString, IsIn, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';

export const CATEGORIAS_DESPESA = ['fixa', 'variavel'] as const;

export class CriarDespesaDto {
  @IsIn(CATEGORIAS_DESPESA, { message: 'Categoria deve ser "fixa" ou "variavel"' })
  categoria!: (typeof CATEGORIAS_DESPESA)[number];

  @IsString()
  @MinLength(1, { message: 'Descreva a despesa (ex.: "Aluguel do imóvel")' })
  descricao!: string;

  @IsNumber({}, { message: 'Informe o valor da despesa' })
  @Min(0.01, { message: 'O valor da despesa deve ser maior que zero' })
  valor!: number;

  @IsOptional()
  @IsDateString({}, { message: 'Data da despesa inválida' })
  dataDespesa?: string;

  @IsOptional()
  @IsString()
  observacoes?: string;
}
