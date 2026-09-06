/**
 * Chave simétrica do pgcrypto (pgp_sym_encrypt/decrypt) — vem de variável de
 * ambiente, nunca do banco. Gestão de chave (rotação, KMS, auditoria) é
 * escopo da issue #26; aqui só garantimos que o dado não fica em texto claro
 * no banco, que é o critério de aceite desta issue (#9).
 */
export function chaveCifragem(): string {
  return process.env.PGCRYPTO_KEY ?? 'apenas_para_dev_troque_em_producao_pgcrypto';
}
