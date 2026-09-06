-- Campos e tabela de suporte à autenticação — ver issue #7.

begin;

alter table usuario
    add column tentativas_login_falhas smallint not null default 0,
    add column bloqueado_ate timestamptz;

-- Refresh tokens: armazenados como hash (nunca o valor em claro), com
-- rotação — cada token só pode ser usado uma vez (reuse indica possível
-- roubo de token e revoga toda a família, ver AuthService.refresh()).
create table sessao_refresh_token (
    id                  uuid primary key default gen_random_uuid(),
    usuario_id          uuid not null references usuario(id) on delete cascade,
    organizacao_id      uuid references organizacao(id) on delete cascade,
    token_hash          text not null unique,
    familia_id          uuid not null,
    expira_em           timestamptz not null,
    revogado_em         timestamptz,
    criado_em           timestamptz not null default now()
);

create index idx_sessao_refresh_token_usuario on sessao_refresh_token (usuario_id);
create index idx_sessao_refresh_token_familia on sessao_refresh_token (familia_id);

alter table sessao_refresh_token enable row level security;
alter table sessao_refresh_token force row level security;

-- Sessão só enxerga/revoga os próprios refresh tokens. Sem exceção nem para
-- coordenação: token de sessão é estritamente pessoal.
create policy sessao_refresh_token_isolamento on sessao_refresh_token
    using (usuario_id = app_current_usuario_id());

grant select, insert, update on sessao_refresh_token to app_runtime;

-- ---------------------------------------------------------------------------
-- app_auth_service: única exceção deliberada ao isolamento por organização em
-- `usuario`. Login precisa localizar a conta pelo e-mail ANTES de sabermos
-- organizacao_id/papel (é exatamente o dado que ainda não temos) — por isso
-- esta política concede leitura/escrita irrestrita em `usuario` só para essa
-- role específica, nunca para app_runtime. Ver /db/roles.sql e
-- /backend/src/database/database.module.ts.
-- ---------------------------------------------------------------------------

grant select, update on usuario to app_auth_service;

create policy usuario_leitura_servico_auth on usuario
    for select
    using (current_user = 'app_auth_service');

create policy usuario_update_servico_auth on usuario
    for update
    using (current_user = 'app_auth_service');

-- Pegadinha real de RLS (encontrada rodando os testes de #7, não por
-- inspeção): a política `usuario_leitura_servico_onboarding` (0002) referencia
-- `organizacao` numa subquery. O Postgres verifica privilégio de SELECT em
-- TODA relação referenciada por TODA política permissiva de uma tabela na
-- reescrita da query — mesmo que a condição daquela política específica
-- (`current_user = 'app_onboarding'`) seja falsa para a sessão atual. Ou seja:
-- qualquer role que faça SELECT em `usuario` precisa também de SELECT em
-- `organizacao`, nem que seja só para o planner conseguir reescrever a query;
-- a RLS de `organizacao` continua bloqueando o que essa role de fato enxerga.
-- Sem este GRANT, todo login (mesmo com e-mail inexistente) falhava com
-- "permission denied for table organizacao" em vez de simplesmente não achar
-- a linha.
grant select on organizacao to app_auth_service;

commit;
