/**
 * Lista de bloqueio da aplicação — reforça (com erro 400 legível) a mesma
 * checagem que já existe como CONSTRAINT no banco (`chk_slug_nao_reservado`
 * em 0001_schema_inicial.sql). As duas precisam ficar em sincronia.
 */
export const SLUGS_RESERVADOS = new Set(['admin', 'api', 'www', 'app', 'suporte', 'metanoia']);

export function gerarSlug(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}
