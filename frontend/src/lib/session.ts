import { decodificarAccessToken } from './jwt';
import type { Papel } from './types';

const CHAVE_SESSAO = 'metanoia_sessao';

export interface Sessao {
  accessToken: string;
  refreshToken: string;
}

export interface Identidade {
  usuarioId: string;
  organizacaoId: string | null;
  papel: Papel;
}

export function lerSessao(): Sessao | null {
  const bruto = localStorage.getItem(CHAVE_SESSAO);
  if (!bruto) return null;
  try {
    return JSON.parse(bruto);
  } catch {
    return null;
  }
}

export function salvarSessao(sessao: Sessao): void {
  localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
}

export function limparSessao(): void {
  localStorage.removeItem(CHAVE_SESSAO);
}

export function identidadeAtual(): Identidade | null {
  const sessao = lerSessao();
  if (!sessao) return null;
  const claims = decodificarAccessToken(sessao.accessToken);
  if (!claims) return null;
  return { usuarioId: claims.sub, organizacaoId: claims.org, papel: claims.papel as Papel };
}
