export interface AccessClaims {
  sub: string;
  org: string | null;
  papel: string;
}

/** Decodifica o payload do JWT só para leitura no cliente (papel/organizacaoId) — a validação de verdade é sempre no backend. */
export function decodificarAccessToken(token: string): AccessClaims | null {
  try {
    const payload = token.split('.')[1];
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch {
    return null;
  }
}
