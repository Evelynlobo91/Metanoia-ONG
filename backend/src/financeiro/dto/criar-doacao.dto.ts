import { IsDateString, IsIn, IsNumber, IsOptional, IsString, Min, MinLength, ValidateIf } from 'class-validator';

export const TIPOS_DOACAO = ['dinheiro', 'alimento', 'roupa', 'higiene', 'outro'] as const;

/** Espelha a constraint chk_doacao_dados_por_tipo (migration 0012): dinheiro exige valor, item exige descrição. */
export class CriarDoacaoDto {
  @IsIn(TIPOS_DOACAO, { message: 'Tipo de doação inválido' })
  tipo!: (typeof TIPOS_DOACAO)[number];

  @ValidateIf((dto) => dto.tipo === 'dinheiro')
  @IsNumber({}, { message: 'Informe o valor doado' })
  @Min(0.01, { message: 'O valor doado deve ser maior que zero' })
  valor?: number;

  @ValidateIf((dto) => dto.tipo !== 'dinheiro')
  @IsString()
  @MinLength(1, { message: 'Descreva o que foi doado (ex.: "20kg de arroz")' })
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
