-- Schema inicial multi-tenant — ver ADR 0001 e /docs/modelo-dados.md
-- Referência: issues #2, #6, #7, #8, #40
--
-- Convenção de sessão usada pelas políticas de RLS abaixo: o backend, logo após
-- validar o token de autenticação e ANTES de rodar qualquer outra query na mesma
-- transação, deve executar:
--   SET LOCAL app.current_organizacao_id = '<uuid da organização do token>';
--   SET LOCAL app.current_usuario_id     = '<uuid do usuário do token>';
--   SET LOCAL app.current_papel          = '<papel do token>';
-- Nunca aceitar esses valores vindos do corpo/query da requisição — sempre do
-- token já validado. `SET LOCAL` limita o valor à transação atual, evitando que
-- vaze para outra requisição que reutilize a mesma conexão do pool.

begin;

create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";

-- ---------------------------------------------------------------------------
-- Catálogo de tipos de organização (dado global da plataforma, curado por
-- Platform Admin — ver ADR 0001). Não é escopado por organização.
-- ---------------------------------------------------------------------------

create table tipo_organizacao (
    id              uuid primary key default gen_random_uuid(),
    chave           text not null unique,
    nome_exibicao   text not null,
    descricao       text,
    criado_em       timestamptz not null default now()
);

create table tipo_organizacao_termo_padrao (
    id                      uuid primary key default gen_random_uuid(),
    tipo_organizacao_id     uuid not null references tipo_organizacao(id) on delete cascade,
    chave_termo             text not null,
    valor_padrao            text not null,
    unique (tipo_organizacao_id, chave_termo)
);

-- ---------------------------------------------------------------------------
-- Organização (tenant raiz)
-- ---------------------------------------------------------------------------

create table organizacao (
    id                  uuid primary key default gen_random_uuid(),
    nome                text not null,
    slug                text not null unique,
    tipo_organizacao_id uuid not null references tipo_organizacao(id),
    logo_url            text,
    capa_url            text,
    status              text not null default 'pendente'
                            check (status in ('pendente', 'ativa')),
    onboarding_etapa     smallint not null default 0
                            check (onboarding_etapa between 0 and 4),
    onboarding_concluido boolean not null default false,
    criado_em           timestamptz not null default now(),
    atualizado_em       timestamptz not null default now()
);

create index idx_organizacao_slug on organizacao (slug);

-- Slugs reservados (ver critério de aceite de #40) — checagem de aplicação,
-- reforçada aqui como constraint para não depender só do backend.
alter table organizacao
    add constraint chk_slug_nao_reservado
    check (slug not in ('admin', 'api', 'www', 'app', 'suporte', 'metanoia'));

create table organizacao_termo (
    id              uuid primary key default gen_random_uuid(),
    organizacao_id  uuid not null references organizacao(id) on delete cascade,
    chave_termo     text not null,
    valor           text not null,
    unique (organizacao_id, chave_termo)
);

-- ---------------------------------------------------------------------------
-- Usuários (pertencem a uma organização, exceto platform_admin)
-- ---------------------------------------------------------------------------

create table usuario (
    id              uuid primary key default gen_random_uuid(),
    organizacao_id  uuid references organizacao(id) on delete cascade,
    email           text not null unique,
    senha_hash      text not null,
    nome            text not null,
    telefone        text,
    papel           text not null check (papel in (
                        'coordenacao_administracao',
                        'equipe_tecnica',
                        'voluntaria_plantao',
                        'financeiro_doacoes',
                        'platform_admin'
                    )),
    mfa_habilitado  boolean not null default false,
    mfa_secret      text,
    status          text not null default 'ativo' check (status in ('ativo', 'desativado')),
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz not null default now(),
    constraint chk_platform_admin_sem_organizacao
        check (
            (papel = 'platform_admin' and organizacao_id is null)
            or (papel <> 'platform_admin' and organizacao_id is not null)
        )
);

create index idx_usuario_organizacao on usuario (organizacao_id);

-- ---------------------------------------------------------------------------
-- Vagas (vaga/leito, baia/gaiola conforme dicionário de termos)
-- ---------------------------------------------------------------------------

create table vaga (
    id              uuid primary key default gen_random_uuid(),
    organizacao_id  uuid not null references organizacao(id) on delete cascade,
    identificador   text not null,
    status          text not null default 'disponivel' check (status in ('disponivel', 'ocupada')),
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz not null default now()
);

create index idx_vaga_organizacao on vaga (organizacao_id);

-- ---------------------------------------------------------------------------
-- Pessoa atendida (nome neutro no banco para "acolhida"/"animal resgatado"/
-- "beneficiário" — o rótulo de tela vem de organizacao_termo)
-- ---------------------------------------------------------------------------

create table pessoa_atendida (
    id              uuid primary key default gen_random_uuid(),
    organizacao_id  uuid not null references organizacao(id) on delete cascade,
    vaga_id         uuid references vaga(id) on delete set null,
    codinome        text not null,
    status          text not null default 'ativo' check (status in ('ativo', 'desligado')),
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz not null default now()
);

create index idx_pessoa_atendida_organizacao on pessoa_atendida (organizacao_id);

-- Tabela separada (não colunas a mais) para dado de identificação real —
-- ver /docs/modelo-dados.md, estratégia de pseudonimização. Isso permite que
-- a política de RLS restrinja esta tabela inteira a dois perfis, sem precisar
-- mascarar coluna a coluna em cada query.
create table pessoa_atendida_identificacao (
    id                          uuid primary key default gen_random_uuid(),
    pessoa_atendida_id          uuid not null unique references pessoa_atendida(id) on delete cascade,
    organizacao_id              uuid not null references organizacao(id) on delete cascade,
    nome_real_cifrado           bytea not null,
    cpf_cifrado                 bytea,
    endereco_cifrado            bytea,
    telefone_cifrado            bytea,
    data_nascimento_cifrado     bytea,
    criado_em                   timestamptz not null default now(),
    atualizado_em                timestamptz not null default now()
);

create index idx_pessoa_atendida_identificacao_organizacao on pessoa_atendida_identificacao (organizacao_id);

-- ---------------------------------------------------------------------------
-- Trigger utilitário: mantém atualizado_em correto sem depender do backend
-- lembrar de setá-lo em todo UPDATE.
-- ---------------------------------------------------------------------------

create or replace function set_atualizado_em()
returns trigger as $$
begin
    new.atualizado_em := now();
    return new;
end;
$$ language plpgsql;

create trigger trg_organizacao_atualizado_em
    before update on organizacao
    for each row execute function set_atualizado_em();

create trigger trg_usuario_atualizado_em
    before update on usuario
    for each row execute function set_atualizado_em();

create trigger trg_vaga_atualizado_em
    before update on vaga
    for each row execute function set_atualizado_em();

create trigger trg_pessoa_atendida_atualizado_em
    before update on pessoa_atendida
    for each row execute function set_atualizado_em();

create trigger trg_pessoa_atendida_identificacao_atualizado_em
    before update on pessoa_atendida_identificacao
    for each row execute function set_atualizado_em();

commit;
