import { Global, Module, OnModuleDestroy } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Pool } from 'pg';
import { AUTH_SERVICE_POOL, ONBOARDING_POOL, RUNTIME_POOL } from './database.tokens';
import { TenantContextService } from './tenant-context.service';

/**
 * Três roles de banco distintas, por design (ADR 0001, princípio de menor
 * privilégio):
 *
 * - app_auth_service: só usada por AuthService para localizar usuário por
 *   e-mail e contabilizar tentativas de login ANTES de sabermos a quem/qual
 *   organização a requisição pertence — é a única exceção deliberada ao
 *   isolamento por organizacao_id em usuario, e só enxerga a tabela usuario.
 * - app_onboarding: só usada por OnboardingService para criar a organização e
 *   a primeira usuária (#40), ANTES de existir qualquer sessão de tenant —
 *   só enxerga organização/usuário ainda `pendente` (ver 0002, 0007).
 * - app_runtime: usada para tudo mais, sempre dentro de um contexto de
 *   tenant já estabelecido (SET LOCAL app.current_*), sujeita a RLS normal.
 */
@Global()
@Module({
  providers: [
    {
      provide: AUTH_SERVICE_POOL,
      useFactory: () =>
        new Pool({
          connectionString:
            process.env.DATABASE_URL_AUTH_SERVICE ??
            'postgres://app_auth_service:apenas_para_teste_local@localhost:5432/metanoia',
        }),
    },
    {
      provide: RUNTIME_POOL,
      useFactory: () =>
        new Pool({
          connectionString:
            process.env.DATABASE_URL_RUNTIME ??
            'postgres://app_runtime:apenas_para_teste_local@localhost:5432/metanoia',
        }),
    },
    {
      provide: ONBOARDING_POOL,
      useFactory: () =>
        new Pool({
          connectionString:
            process.env.DATABASE_URL_ONBOARDING ??
            'postgres://app_onboarding:apenas_para_teste_local@localhost:5432/metanoia',
        }),
    },
    TenantContextService,
  ],
  exports: [AUTH_SERVICE_POOL, RUNTIME_POOL, ONBOARDING_POOL, TenantContextService],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(private readonly moduleRef: ModuleRef) {}

  // Sem isso, as Pool ficam com conexões TCP abertas após o Nest desligar
  // (visível em testes como "Jest did not exit" — e em produção, como
  // conexões penduradas no Postgres a cada reinício do processo).
  async onModuleDestroy(): Promise<void> {
    await Promise.all([
      this.moduleRef.get<Pool>(AUTH_SERVICE_POOL, { strict: false }).end(),
      this.moduleRef.get<Pool>(RUNTIME_POOL, { strict: false }).end(),
      this.moduleRef.get<Pool>(ONBOARDING_POOL, { strict: false }).end(),
    ]);
  }
}
