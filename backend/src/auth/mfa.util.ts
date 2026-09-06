import { authenticator } from 'otplib';

/** Papéis para os quais MFA é obrigatório, sem exceção — ver ADR 0001 e issue #7. */
export const PAPEIS_COM_MFA_OBRIGATORIO = new Set(['coordenacao_administracao', 'platform_admin']);

export function gerarSegredoMfa(): string {
  return authenticator.generateSecret();
}

export function verificarCodigoMfa(segredo: string, codigo: string): boolean {
  try {
    return authenticator.check(codigo, segredo);
  } catch {
    return false;
  }
}
