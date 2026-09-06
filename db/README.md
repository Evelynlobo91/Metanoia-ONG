# Banco de dados

Schema inicial multi-tenant. Ver [`/docs/modelo-dados.md`](../docs/modelo-dados.md) para o diagrama e a classificação de sensibilidade, e o [ADR 0001](../docs/adr/0001-multi-tenancy-e-autonomia.md) para a decisão de arquitetura.

## Aplicar em desenvolvimento

```bash
createdb metanoia_dev
psql metanoia_dev -f migrations/0001_schema_inicial.sql
psql metanoia_dev -f migrations/0002_row_level_security.sql
psql metanoia_dev -f migrations/0003_seed_tipos_organizacao.sql
```

## Testar isolamento manualmente

```sql
-- simula uma requisição autenticada da organização X, papel voluntária
begin;
set local app.current_organizacao_id = '<uuid-organizacao-x>';
set local app.current_usuario_id = '<uuid-usuario>';
set local app.current_papel = 'voluntaria_plantao';

select * from pessoa_atendida;              -- deve retornar só linhas de X
select * from pessoa_atendida_identificacao; -- deve retornar 0 linhas (voluntária não acessa)
commit;
```

## Pendências (não incluídas neste schema inicial)

- Ferramenta de migrations versionada (TypeORM/Prisma) para substituir a aplicação manual dos arquivos SQL — decisão ainda em aberto em #3.
- Role de banco dedicada para o endpoint de onboarding (`app_onboarding`), com privilégio mínimo — ver nota no fim de `0002_row_level_security.sql` e issue #32.
- Testes automatizados de RLS cobrindo as combinações perfil × organização — issue #6 (critério de aceite) e #27.
- Cifragem efetiva das colunas `*_cifrado` via `pgcrypto` (`pgp_sym_encrypt`/`pgp_sym_decrypt`) a partir do backend, com gestão de chave fora do banco — issue #26.
