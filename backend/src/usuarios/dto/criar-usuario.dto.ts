import { IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';

/**
 * Nunca inclui `platform_admin` — de propósito (ADR 0001, seção 5: "não pode
 * criar papel com escopo fora da própria organização"). O check constraint
 * `chk_platform_admin_sem_organizacao` (0001) já barraria isso no banco, mas
 * validar aqui devolve um 400 legível em vez de um erro de constraint cru.
 */
export const PAPEIS_ATRIBUIVEIS_PELA_ORGANIZACAO = [
  'coordenacao_administracao',
  'equipe_tecnica',
  'voluntaria_plantao',
  'financeiro_doacoes',
] as const;

export class CriarUsuarioDto {
  @IsString()
  @MinLength(1, { message: 'Informe o nome da voluntária/membro da equipe' })
  nome!: string;

  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe uma senha inicial' })
  senha!: string;

  @IsIn(PAPEIS_ATRIBUIVEIS_PELA_ORGANIZACAO, { message: 'Selecione um perfil de acesso válido' })
  papel!: (typeof PAPEIS_ATRIBUIVEIS_PELA_ORGANIZACAO)[number];

  @IsOptional()
  @IsString()
  telefone?: string;
}
