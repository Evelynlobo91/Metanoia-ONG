# Banco de dados

Schema inicial multi-tenant. Ver [`/docs/modelo-dados.md`](../docs/modelo-dados.md) para o diagrama e a classificação de sensibilidade, e o [ADR 0001](../docs/adr/0001-multi-tenancy-e-autonomia.md) para a decisão de arquitetura.

## Aplicar migrations (#3)

As migrations são aplicadas pelo executor em `backend/scripts/migrar.js` ([ADR 0002](../docs/adr/0002-stack-autenticacao-migrations.md)). Ele registra cada arquivo aplicado em `schema_migracao` com um checksum. Por isso, **migration aplicada não se edita**: corrige-se com uma migration nova, e o executor recusa rodar se detectar um arquivo alterado. Sempre use uma conexão de **dono** do schema, nunca a de runtime.

`roles.sql` cria as roles de aplicação e precisa rodar **antes** das migrations, porque `0002` já concede GRANTs a elas. A flag `--roles` aplica o arquivo se as roles ainda não existem no cluster.

```bash
cd backend
export DATABASE_URL_MIGRACAO=postgres://postgres@localhost:5432/metanoia_dev
createdb metanoia_dev
npm run db:migrar -- --roles     # roles (se faltarem) + migrations pendentes
npm run db:migrar -- --status    # o que está aplicado/pendente
```

Banco que já tinha sido montado à mão antes do executor: confira que todas as migrations estão aplicadas e rode `npm run db:migrar -- --baseline` uma vez. Isso só registra, sem executar nada.

## Rodar a suíte de testes de RLS

`--recriar` apaga e recria o banco, e só é aceito para nomes terminados em `_test` ou `_rls`:

```bash
cd backend
DATABASE_URL_MIGRACAO=postgres://postgres@localhost:5432/metanoia_rls npm run db:migrar -- --recriar
psql -h localhost -U postgres -d metanoia_rls -v ON_ERROR_STOP=1 -f ../db/tests/test_rls.sql
```

`tests/test_rls.sql` cria duas organizações de teste, um usuário por perfil (incluindo `platform_admin`), e testa — sob uma role que **é dona** das tabelas (para provar que `FORCE ROW LEVEL SECURITY` realmente impede bypass do dono) — isolamento entre organizações, bloqueio de identificação para voluntária/financeiro, ausência de acesso de rotina do `platform_admin` a dado operacional, tentativa de insert cross-tenant, restrição de escrita no catálogo `tipo_organizacao` a `platform_admin`, e (desde #11/#28) a revogação de sessão ao desativar uma conta. Se qualquer asserção falhar, o script para e sai com erro — sinal único de pass/fail. Roda automaticamente em CI a cada push/PR (`.github/workflows/ci.yml`, #13).

Rodar contra um banco **descartável**, recriado do zero a cada execução (o script cria a role `app_runtime` e assume posse das tabelas — não é para rodar contra um ambiente com dados reais).

Esta suíte já pegou e levou à correção de dois bugs reais antes de qualquer deploy:
- GUCs customizados do Postgres (`app.current_*`) voltam para string vazia (`''`), não `NULL`, depois de um `COMMIT`/`ROLLBACK` — um `::uuid` direto quebrava com erro de sintaxe. Corrigido com as funções `app_current_organizacao_id()` / `app_current_usuario_id()` / `app_current_papel()`, que tratam `''` como `NULL` antes de qualquer política usar o valor.
- `tipo_organizacao` e `tipo_organizacao_termo_padrao` tinham RLS habilitado mas sem `FORCE` — como a role de runtime é dona dessas tabelas, qualquer perfil de organização conseguia escrever no catálogo global, ignorando a restrição a `platform_admin`. Corrigido adicionando `FORCE ROW LEVEL SECURITY` também nessas duas tabelas.

## Pendências (não incluídas neste schema inicial)

- Role de banco dedicada para o endpoint de onboarding (`app_onboarding`), com privilégio mínimo — ver nota no fim de `0002_row_level_security.sql` e issue #32.
- Cifragem efetiva das colunas `*_cifrado` via `pgcrypto` (`pgp_sym_encrypt`/`pgp_sym_decrypt`) a partir do backend, com gestão de chave fora do banco — issue #26.
