-- Row-Level Security — ver ADR 0001, /docs/modelo-dados.md, issues #6, #8, #27.
--
-- Toda política abaixo assume que o backend já executou, na mesma transação:
--   SET LOCAL app.current_organizacao_id = '<uuid>';
--   SET LOCAL app.current_usuario_id     = '<uuid>';
--   SET LOCAL app.current_papel          = '<papel>';
-- current_setting(..., true) retorna NULL se a variável NUNCA foi definida
-- nesta sessão — mas depois que uma variável de sessão (placeholder) é
-- definida uma vez com SET LOCAL, ao fim da transação (COMMIT ou ROLLBACK)
-- ela não volta a NULL: volta para string vazia (''). Um `''::uuid` direto
-- estoura erro de sintaxe (e um bug assim já foi pego pelos testes em
-- /db/tests/test_rls.sql, no cenário do platform_admin, que não define
-- app.current_organizacao_id de propósito). Por isso todo acesso a essas
-- variáveis passa pelas funções abaixo, que tratam '' como NULL — e uma
-- comparação com NULL nunca é verdadeira, então o resultado continua sendo
-- fechar o acesso por padrão, não abrir.
--
-- IMPORTANTE: por padrão o Postgres deixa o DONO da tabela ignorar RLS, então
-- se a role de conexão da aplicação também for a dona destas tabelas, todas as
-- políticas abaixo seriam ignoradas silenciosamente para ela. Por isso cada
-- tabela sensível recebe também `FORCE ROW LEVEL SECURITY`, que aplica as
-- políticas mesmo para o dono da tabela (só um superusuário real escapa
-- disso). Ainda assim, o ideal (ver #32, menor privilégio) é a role usada em
-- runtime pela aplicação NUNCA ser a mesma role que roda as migrations/é dona
-- do schema.

begin;

create or replace function app_current_organizacao_id() returns uuid as $$
    select nullif(current_setting('app.current_organizacao_id', true), '')::uuid
$$ language sql stable;

create or replace function app_current_usuario_id() returns uuid as $$
    select nullif(current_setting('app.current_usuario_id', true), '')::uuid
$$ language sql stable;

create or replace function app_current_papel() returns text as $$
    select nullif(current_setting('app.current_papel', true), '')
$$ language sql stable;

-- ---------------------------------------------------------------------------
-- Catálogo global (tipo_organizacao, termos padrão): leitura livre para
-- qualquer sessão autenticada (necessário no onboarding, antes de a sessão
-- ter organização definida); escrita restrita a platform_admin.
-- ---------------------------------------------------------------------------

alter table tipo_organizacao enable row level security;
alter table tipo_organizacao force row level security;
alter table tipo_organizacao_termo_padrao enable row level security;
alter table tipo_organizacao_termo_padrao force row level security;

create policy tipo_organizacao_leitura_publica on tipo_organizacao
    for select
    using (true);

create policy tipo_organizacao_escrita_platform_admin on tipo_organizacao
    for insert with check (app_current_papel() = 'platform_admin');
create policy tipo_organizacao_update_platform_admin on tipo_organizacao
    for update using (app_current_papel() = 'platform_admin');
create policy tipo_organizacao_delete_platform_admin on tipo_organizacao
    for delete using (app_current_papel() = 'platform_admin');

create policy tipo_organizacao_termo_padrao_leitura_publica on tipo_organizacao_termo_padrao
    for select
    using (true);

create policy tipo_organizacao_termo_padrao_escrita_platform_admin on tipo_organizacao_termo_padrao
    for insert with check (app_current_papel() = 'platform_admin');
create policy tipo_organizacao_termo_padrao_update_platform_admin on tipo_organizacao_termo_padrao
    for update using (app_current_papel() = 'platform_admin');
create policy tipo_organizacao_termo_padrao_delete_platform_admin on tipo_organizacao_termo_padrao
    for delete using (app_current_papel() = 'platform_admin');

-- ---------------------------------------------------------------------------
-- Organização: uma sessão só enxerga a própria organização. Platform_admin
-- não recebe bypass geral aqui de propósito (ver ADR 0001) — qualquer rota de
-- suporte que precise disso é responsabilidade de #24 (auditoria), fora deste
-- schema inicial.
-- ---------------------------------------------------------------------------

alter table organizacao enable row level security;
alter table organizacao force row level security;

create policy organizacao_isolamento on organizacao
    using (id = app_current_organizacao_id());

-- Criação de organização (cadastro/onboarding, #40) acontece antes de existir
-- uma sessão com organizacao_id — a política acima bloquearia esse insert
-- (id = app_current_organizacao_id() nunca é verdadeiro quando a GUC não foi
-- definida). Por isso existe uma política adicional e permissiva, restrita a
-- uma role dedicada só para esse propósito. Ver /db/roles.sql.
create policy organizacao_insercao_servico_onboarding on organizacao
    for insert
    with check (current_user = 'app_onboarding');

-- INSERT ... RETURNING é avaliado contra políticas de SELECT — sem esta
-- política, app_onboarding não conseguiria ler de volta o id que acabou de
-- criar. Escopo mínimo: só linhas ainda `pendente` (nunca uma organização já
-- ativa), então mesmo uma conexão comprometida desta role não expõe dado de
-- produção, só cadastros ainda não confirmados por e-mail (ver #40).
create policy organizacao_leitura_servico_onboarding on organizacao
    for select
    using (current_user = 'app_onboarding' and status = 'pendente');

alter table organizacao_termo enable row level security;
alter table organizacao_termo force row level security;

create policy organizacao_termo_leitura on organizacao_termo
    for select
    using (organizacao_id = app_current_organizacao_id());

create policy organizacao_termo_escrita on organizacao_termo
    for insert with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
    );

create policy organizacao_termo_update on organizacao_termo
    for update using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
    );

create policy organizacao_termo_delete on organizacao_termo
    for delete using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
    );

-- ---------------------------------------------------------------------------
-- Usuário: isolado por organização; qualquer papel lê a própria conta;
-- só coordenação lê/gerencia as demais contas da mesma organização.
-- ---------------------------------------------------------------------------

alter table usuario enable row level security;
alter table usuario force row level security;

create policy usuario_leitura on usuario
    for select
    using (
        organizacao_id = app_current_organizacao_id()
        and (
            id = app_current_usuario_id()
            or app_current_papel() = 'coordenacao_administracao'
        )
    );

create policy usuario_escrita on usuario
    for insert with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
    );

-- Mesma razão da política equivalente em `organizacao`: o onboarding cria a
-- primeira usuária (Coordenação/Administração) da organização antes de haver
-- qualquer sessão de tenant. Restrito à role dedicada de onboarding.
create policy usuario_insercao_servico_onboarding on usuario
    for insert
    with check (current_user = 'app_onboarding');

-- Mesmo raciocínio da política de SELECT equivalente em `organizacao`: só
-- para permitir RETURNING no insert da primeira usuária, e só enquanto a
-- organização correspondente ainda está pendente.
create policy usuario_leitura_servico_onboarding on usuario
    for select
    using (
        current_user = 'app_onboarding'
        and organizacao_id in (select id from organizacao where status = 'pendente')
    );

create policy usuario_update on usuario
    for update using (
        organizacao_id = app_current_organizacao_id()
        and (
            id = app_current_usuario_id()
            or app_current_papel() = 'coordenacao_administracao'
        )
    );

-- ---------------------------------------------------------------------------
-- Vaga: isolada por organização; todos os perfis internos podem ler/atualizar
-- ocupação (voluntária de plantão inclusive); financeiro não precisa e por
-- ora também não é bloqueado aqui (vaga não é ficha de acolhimento) — revisar
-- se a coordenação decidir restringir.
-- ---------------------------------------------------------------------------

alter table vaga enable row level security;
alter table vaga force row level security;

create policy vaga_isolamento on vaga
    using (organizacao_id = app_current_organizacao_id());

-- ---------------------------------------------------------------------------
-- Pessoa atendida: isolada por organização; financeiro/doações não acessa
-- (defesa em profundidade além da restrição de rota da API, ver #8).
-- ---------------------------------------------------------------------------

alter table pessoa_atendida enable row level security;
alter table pessoa_atendida force row level security;

create policy pessoa_atendida_isolamento on pessoa_atendida
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in (
            'coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao'
        )
    );

-- ---------------------------------------------------------------------------
-- Identificação da pessoa atendida: a política mais restritiva do sistema.
-- Só coordenação e equipe técnica — nem voluntária, nem financeiro.
-- ---------------------------------------------------------------------------

alter table pessoa_atendida_identificacao enable row level security;
alter table pessoa_atendida_identificacao force row level security;

create policy pessoa_atendida_identificacao_isolamento on pessoa_atendida_identificacao
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in (
            'coordenacao_administracao', 'equipe_tecnica'
        )
    );

-- ---------------------------------------------------------------------------
-- Privilégios de tabela (GRANT). Em qualquer ambiente real as migrations
-- rodam sob uma role dona do schema (ex.: um usuário de administração), e as
-- roles de aplicação (/db/roles.sql) operam só com o que é concedido aqui —
-- elas NÃO são donas das tabelas. `FORCE ROW LEVEL SECURITY` acima é a rede
-- de segurança caso isso mude por engano de operação (é exatamente o cenário
-- que /db/tests/test_rls.sql exercita de propósito, tornando app_runtime
-- dona só para validar que a política ainda vale mesmo assim).
--
-- Privilégio de tabela e política de RLS são checados em conjunto: GRANT sem
-- política permissiva não abre nada, e política sem GRANT também não.
-- ---------------------------------------------------------------------------

grant usage on schema public to app_runtime, app_auth_service, app_onboarding;

grant select on tipo_organizacao, tipo_organizacao_termo_padrao to app_runtime, app_onboarding;
grant insert, update, delete on tipo_organizacao to app_runtime;
grant insert, update, delete on tipo_organizacao_termo_padrao to app_runtime;

grant select, update on organizacao to app_runtime;
grant select, insert on organizacao to app_onboarding;

grant select, insert, update, delete on organizacao_termo to app_runtime;

grant select, insert, update on usuario to app_runtime;
grant select, insert on usuario to app_onboarding;

grant select, insert, update, delete on vaga to app_runtime;
grant select, insert, update, delete on pessoa_atendida to app_runtime;
grant select, insert, update, delete on pessoa_atendida_identificacao to app_runtime;

commit;

-- ---------------------------------------------------------------------------
-- Nota sobre o fluxo de onboarding (#40): o endpoint `POST /api/organizacoes`
-- roda sob `app_onboarding` (ver GRANTs e políticas acima), que só consegue
-- INSERIR em `organizacao` e `usuario` — sem SELECT amplo, sem acesso a
-- nenhuma outra tabela. Todo o resto da aplicação usa `app_runtime`.
-- ---------------------------------------------------------------------------
