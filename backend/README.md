# Backend — Metanoia

Implementa a issue #7 (autenticação: JWT + argon2, MFA/TOTP para perfis administrativos, refresh token com rotação e detecção de reuso, bloqueio de conta por tentativas falhas, rate limiting por IP) sobre o schema de `/db`.

## Rodar os testes

Requer um Postgres com o schema aplicado num banco dedicado a teste (`metanoia_backend_test`). O executor de migrations (#3) recria esse banco do zero, com `roles.sql` + todas as migrations:

```bash
npm install
DATABASE_URL_MIGRACAO=postgres://postgres@localhost:5432/metanoia_backend_test npm run db:migrar -- --recriar
PGPORT_TEST=5432 npm test        # unitários (src/**/*.spec.ts) + e2e (test/**/*.e2e-spec.ts)
PGPORT_TEST=5432 npm run test:cov  # o mesmo, com relatório de cobertura e o limite mínimo de #13
```

`PGPORT_TEST` aponta para a porta do Postgres de teste (default 55432 nos testes, ajustar conforme o ambiente). Os specs em `/test` recriam seus próprios dados de teste a cada execução — **rodar contra um banco recriado do zero**, nunca reaproveitado entre execuções (specs de e2e inserem dados fixos — como e-mails — que colidem com a execução anterior). Roda automaticamente em CI a cada push/PR (`.github/workflows/ci.yml`).

Testes unitários (`src/**/*.spec.ts`, dublês de banco via `jest.fn()`) cobrem os ramos de decisão de `AuthService`, `RolesGuard`, `JwtAuthGuard` e as funções puras de `auth`/`onboarding`; testes de integração (`test/**/*.e2e-spec.ts`) rodam a API real contra Postgres real, RLS incluída.

## Rodar localmente

```bash
cp .env.example .env   # preencher JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
npm run build
npm run start:dev      # node --env-file=.env dist/src/main.js
```

## Variáveis de ambiente

Ver `.env.example`. `JWT_ACCESS_SECRET` e `JWT_REFRESH_SECRET` são obrigatórias em qualquer ambiente, dev incluído — sem valor padrão de propósito (achado da revisão de controle de acesso, #28): um ambiente subindo sem elas configuradas falha ao autenticar/renovar sessão, em vez de cair num segredo público conhecido no código-fonte, que permitiria forjar token de qualquer papel/organização.

## Duas roles de banco, por design

- `app_auth_service`: só usada para localizar a conta por e-mail e contabilizar tentativas de login, antes de sabermos a organização — não enxerga nenhuma outra tabela.
- `app_runtime`: usada em todo o resto, sempre dentro de um contexto de tenant já estabelecido (`TenantContextService`, `SET LOCAL app.current_*`), sujeita ao RLS normal de `/db/migrations`.

Ver `/db/migrations/0004_autenticacao.sql` e o [ADR 0001](../docs/adr/0001-multi-tenancy-e-autonomia.md) para o raciocínio completo.

## Pendências

- Provisionar as roles de banco (`app_runtime`, `app_auth_service`, `app_onboarding`) com senha real por ambiente via secret manager — `/db/roles.sql` usa placeholders de desenvolvimento (#32).
- Onboarding (#40): o e-mail de confirmação ainda não é enviado de verdade — o token volta na própria resposta de `POST /organizacoes` (ver `TODO` em `onboarding.service.ts`). Não pode ir para produção assim; falta integrar um provedor de e-mail.
