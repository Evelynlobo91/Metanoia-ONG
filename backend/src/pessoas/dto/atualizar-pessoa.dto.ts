import { IsIn, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

/** Sem `vagaId` aqui — mesmo motivo de CriarPessoaDto (achado #28): vínculo com vaga é sempre via POST /vagas/:id/ocupar e /liberar. */
export class AtualizarPessoaDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Informe um codinome' })
  codinome?: string;

  @IsOptional()
  @IsIn(['ativo', 'desligado'], { message: 'Status deve ser "ativo" ou "desligado"' })
  status?: string;

  /** Quem é responsável por esta ficha (#16) — o serviço confirma que é
   * membro de equipe_tecnica da MESMA organização antes de gravar (mesma
   * lição do achado #28: um FK sozinho não garante isso, bypassa RLS). */
  @IsOptional()
  @IsUUID(undefined, { message: 'Selecione um membro válido da equipe técnica' })
  responsavelId?: string;
}
