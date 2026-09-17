import { IsString, MinLength } from 'class-validator';

/**
 * De propósito sem `vagaId` aqui (achado da revisão de #28): a foreign key de
 * `pessoa_atendida.vaga_id` não é filtrada por RLS, então aceitar um vagaId
 * arbitrário no corpo permitia vincular a ficha a uma vaga de OUTRA
 * organização. Vincular vaga é sempre via POST /vagas/:id/ocupar, que
 * confirma posse pela própria query (RLS) antes de gravar.
 */
export class CriarPessoaDto {
  @IsString()
  @MinLength(1, { message: 'Informe um codinome' })
  codinome!: string;
}
