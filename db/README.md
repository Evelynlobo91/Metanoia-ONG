# Banco de dados

Schema inicial multi-tenant. Ver [`/docs/modelo-dados.md`](../docs/modelo-dados.md) para o diagrama e a classificação de sensibilidade, e o [ADR 0001](../docs/adr/0001-multi-tenancy-e-autonomia.md) para a decisão de arquitetura.

## Aplicar em desenvolvimento

`roles.sql` cria as roles de aplicação e precisa rodar **antes** das migrations, porque `0002` já concede GRANTs a elas.

```bash
createdb metanoia_dev
psql metanoia_dev -f roles.sql
psql metanoia_dev -f migrations/0001_schema_inicial.sql
psql metanoia_dev -f migrations/0002_row_level_security.sql
psql metanoia_dev -f migrations/0003_seed_tipos_organizacao.sql
psql metanoia_dev -f migrations/0004_autenticacao.sql
```

## Rodar a suíte de testes de RLS

```bash
createdb metanoia_test
psql metanoia_test -f migrations/0001_schema_inicial.sql
psql metanoia_test -f migrations/0002_row_level_security.sql
psql metanoia_test -f migrations/0003_seed_tipos_organizacao.sql
psql metanoia_test -v ON_ERROR_STOP=1 -f tests/test_rls.sql
```

`tests/test_rls.sql` cria duas organizações de teste, um usuário por perfil (incluindo `platform_admin`), e testa — sob uma role que **é dona** das tabelas (para provar que `FORCE ROW LEVEL SECURITY` realmente impede bypass do dono) — 18 asserções: isolamento entre organizações, bloqueio de identificação para voluntária/financeiro, ausência de acesso de rotina do `platform_admin` a dado operacional, tentativa de insert cross-tenant, e restrição de escrita no catálogo `tipo_organizacao` a `platform_admin`. Se qualquer asserção falhar, o script para e sai com erro — sinal único de pass/fail, adequado para CI (#13).

Rodar contra um banco **descartável**, recriado do zero a cada execução (o script cria a role `app_runtime` e assume posse das tabelas — não é para rodar contra um ambiente com dados reais).

Esta suíte já pegou e levou à correção de dois bugs reais antes de qualquer deploy:
- GUCs customizados do Postgres (`app.current_*`) voltam para string vazia (`''`), não `NULL`, depois de um `COMMIT`/`ROLLBACK` — um `::uuid` direto quebrava com erro de sintaxe. Corrigido com as funções `app_current_organizacao_id()` / `app_current_usuario_id()` / `app_current_papel()`, que tratam `''` como `NULL` antes de qualquer política usar o valor.
- `tipo_organizacao` e `tipo_organizacao_termo_padrao` tinham RLS habilitado mas sem `FORCE` — como a role de runtime é dona dessas tabelas, qualquer perfil de organização conseguia escrever no catálogo global, ignorando a restrição a `platform_admin`. Corrigido adicionando `FORCE ROW LEVEL SECURITY` também nessas duas tabelas.

## Pendências (não incluídas neste schema inicial)

- Ferramenta de migrations versionada (TypeORM/Prisma) para substituir a aplicação manual dos arquivos SQL — decisão ainda em aberto em #3.
- Role de banco dedicada para o endpoint de onboarding (`app_onboarding`), com privilégio mínimo — ver nota no fim de `0002_row_level_security.sql` e issue #32.
- Rodar `tests/test_rls.sql` automaticamente em CI a cada mudança de schema — issue #13.
- Cifragem efetiva das colunas `*_cifrado` via `pgcrypto` (`pgp_sym_encrypt`/`pgp_sym_decrypt`) a partir do backend, com gestão de chave fora do banco — issue #26.
