import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

/** Sem `vagaId` aqui — mesmo motivo de CriarPessoaDto (achado #28): vínculo com vaga é sempre via POST /vagas/:id/ocupar e /liberar. */
export class AtualizarPessoaDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Informe um codinome' })
  codinome?: string;

  @IsOptional()
  @IsIn(['ativo', 'desligado'], { message: 'Status deve ser "ativo" ou "desligado"' })
  status?: string;
}
