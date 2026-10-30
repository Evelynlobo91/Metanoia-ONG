import { TenantContextService } from '../database/tenant-context.service';

/**
 * Registra uma LEITURA na auditoria (#24), na mesma transação de tenant de
 * quem leu. Escrita não precisa disso: é auditada por trigger no banco
 * (migration 0014).
 *
 * Autor, papel e organização vêm das GUCs da sessão, dentro de
 * registrar_leitura() (SECURITY DEFINER). Por isso não há parâmetro de
 * autor: o chamador não consegue registrar a leitura em nome de outra pessoa.
 */
export async function registrarLeitura(
  tenantContext: TenantContextService,
  recurso: string,
  recursoId: string | null,
  detalhes?: Record<string, unknown>,
): Promise<void> {
  await tenantContext.query('select registrar_leitura($1, $2, $3)', [
    recurso,
    recursoId,
    detalhes ? JSON.stringify(detalhes) : null,
  ]);
}
