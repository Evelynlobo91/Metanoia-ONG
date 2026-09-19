import { IsDateString, IsOptional } from 'class-validator';

export class FiltroPeriodoDto {
  @IsOptional()
  @IsDateString({}, { message: 'Data inicial inválida' })
  inicio?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data final inválida' })
  fim?: string;
}
