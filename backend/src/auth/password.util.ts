const TAMANHO_MINIMO = 12;

/** Regras deliberadamente simples e determinísticas (sem dependência de dicionário de senhas comuns nesta primeira versão — ver #7). */
export function validarSenhaForte(senha: string): string[] {
  const erros: string[] = [];
  if (senha.length < TAMANHO_MINIMO) {
    erros.push(`A senha deve ter pelo menos ${TAMANHO_MINIMO} caracteres`);
  }
  if (!/[a-z]/.test(senha)) erros.push('A senha deve conter ao menos uma letra minúscula');
  if (!/[A-Z]/.test(senha)) erros.push('A senha deve conter ao menos uma letra maiúscula');
  if (!/[0-9]/.test(senha)) erros.push('A senha deve conter ao menos um número');
  if (!/[^a-zA-Z0-9]/.test(senha)) erros.push('A senha deve conter ao menos um símbolo');
  return erros;
}
