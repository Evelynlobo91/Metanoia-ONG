import { IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class CriarPessoaDto {
  @IsString()
  @MinLength(1)
  codinome!: string;

  @IsOptional()
  @IsUUID()
  vagaId?: string;
}
