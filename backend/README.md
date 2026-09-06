# Backend — Metanoia

Implementa a issue #7 (autenticação: JWT + argon2, MFA/TOTP para perfis administrativos, refresh token com rotação e detecção de reuso, bloqueio de conta por tentativas falhas, rate limiting por IP) sobre o schema de `/db`.

## Rodar os testes

Requer um Postgres com o schema aplicado (ver `/db/README.md`: `roles.sql` + as quatro migrations, num banco dedicado a teste, ex. `metanoia_backend_test`).

```bash
npm install
PGPORT_TEST=5432 npm test
```

`PGPORT_TEST` aponta para a porta do Postgres de teste (default 55432 nos testes, ajustar conforme o ambiente). Os specs em `/test` recriam seus próprios dados de teste a cada execução — rodar contra um banco descartável.

## Duas roles de banco, por design

- `app_auth_service`: só usada para localizar a conta por e-mail e contabilizar tentativas de login, antes de sabermos a organização — não enxerga nenhuma outra tabela.
- `app_runtime`: usada em todo o resto, sempre dentro de um contexto de tenant já estabelecido (`TenantContextService`, `SET LOCAL app.current_*`), sujeita ao RLS normal de `/db/migrations`.

Ver `/db/migrations/0004_autenticacao.sql` e o [ADR 0001](../docs/adr/0001-multi-tenancy-e-autonomia.md) para o raciocínio completo.

## Pendências (fora do escopo desta issue)

- Endpoint de habilitação de MFA (gerar/associar segredo TOTP a uma conta) — hoje o schema já suporta (`mfa_secret`), mas o fluxo de configuração ainda não tem endpoint; contas administrativas precisam ser semeadas com MFA já habilitado.
- Provisionar as roles de banco (`app_runtime`, `app_auth_service`, `app_onboarding`) com senha real por ambiente via secret manager — `/db/roles.sql` usa placeholders de desenvolvimento (#32).
- Onboarding (#40) ainda não implementado — este backend cobre só autenticação.
