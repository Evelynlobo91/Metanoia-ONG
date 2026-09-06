import { Inject, Injectable, Scope } from '@nestjs/common';
import { Pool, PoolClient, QueryResultRow } from 'pg';
import { RUNTIME_POOL } from './database.tokens';

export interface TenantClaims {
  usuarioId: string;
  organizacaoId: string | null;
  papel: string;
}

/**
 * Provider por requisição: abre uma transação sob a role app_runtime e
 * define app.current_organizacao_id / app.current_usuario_id / app.current_papel
 * via set_config(..., true) (equivalente a SET LOCAL, mas parametrizável —
 * SET LOCAL puro não aceita bind parameters). Ver /db/migrations/0002.
 *
 * organizacaoId é passado como '' (nunca `null` bruto) quando ausente
 * (platform_admin), porque as funções app_current_*() do banco tratam ''
 * como equivalente a "não definido" — mesma convenção usada nos testes de
 * RLS em /db/tests/test_rls.sql.
 */
@Injectable({ scope: Scope.REQUEST })
export class TenantContextService {
  private client: PoolClient | null = null;

  constructor(@Inject(RUNTIME_POOL) private readonly pool: Pool) {}

  async begin(claims: TenantClaims): Promise<void> {
    this.client = await this.pool.connect();
    try {
      await this.client.query('BEGIN');
      await this.client.query("select set_config('app.current_usuario_id', $1, true)", [claims.usuarioId]);
      await this.client.query("select set_config('app.current_organizacao_id', $1, true)", [
        claims.organizacaoId ?? '',
      ]);
      await this.client.query("select set_config('app.current_papel', $1, true)", [claims.papel]);
    } catch (erro) {
      this.client.release();
      this.client = null;
      throw erro;
    }
  }

  async query<T extends QueryResultRow = any>(text: string, params?: any[]): Promise<{ rows: T[] }> {
    if (!this.client) {
      throw new Error('TenantContextService.begin() precisa ser chamado antes de query()');
    }
    return this.client.query<T>(text, params);
  }

  async commit(): Promise<void> {
    if (!this.client) return;
    await this.client.query('COMMIT');
    this.client.release();
    this.client = null;
  }

  async rollback(): Promise<void> {
    if (!this.client) return;
    await this.client.query('ROLLBACK');
    this.client.release();
    this.client = null;
  }
}
