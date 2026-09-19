-- Issue #15: módulo financeiro e de doações — registro de doações (dinheiro
-- e itens) e despesas, com prestação de contas exportável.
--
-- Acesso restrito a Coordenação/Administração e Financeiro/Doações — por
-- SIMETRIA com a restrição já existente no sentido contrário (financeiro não
-- acessa fichas de acolhimento, #8/0005): dado financeiro tampouco é
-- necessário para quem faz atendimento direto (equipe técnica, voluntária de
-- plantão) — "cada perfil vê só o necessário" (ADR 0001).

begin;

create table doacao (
    id              uuid primary key default gen_random_uuid(),
    organizacao_id  uuid not null references organizacao(id) on delete cascade,
    tipo            text not null check (tipo in ('dinheiro', 'alimento', 'roupa', 'higiene', 'outro')),
    valor           numeric(12,2),
    descricao       text,
    doador_nome     text,
    data_doacao     date not null default current_date,
    observacoes     text,
    registrado_por  uuid references usuario(id),
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz not null default now(),
    -- Espelha a validação de app (CriarDoacaoDto): doação em dinheiro exige
    -- valor; doação em item exige descrição do que foi doado.
    constraint chk_doacao_dados_por_tipo check (
        (tipo = 'dinheiro' and valor is not null and valor > 0)
        or (tipo <> 'dinheiro' and descricao is not null and length(trim(descricao)) > 0)
    )
);

create index idx_doacao_organizacao on doacao (organizacao_id);
create index idx_doacao_data on doacao (organizacao_id, data_doacao);

-- `categoria` distingue despesa fixa (aluguel, contas) de variável — a issue
-- pede "preparar campo para quando houver regularização do imóvel": não é
-- uma tabela/relação nova, só esta categoria já dá pra separar as duas
-- visões na prestação de contas.
create table despesa (
    id              uuid primary key default gen_random_uuid(),
    organizacao_id  uuid not null references organizacao(id) on delete cascade,
    categoria       text not null check (categoria in ('fixa', 'variavel')),
    descricao       text not null,
    valor           numeric(12,2) not null check (valor > 0),
    data_despesa    date not null default current_date,
    observacoes     text,
    registrado_por  uuid references usuario(id),
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz not null default now()
);

create index idx_despesa_organizacao on despesa (organizacao_id);
create index idx_despesa_data on despesa (organizacao_id, data_despesa);

create trigger trg_doacao_atualizado_em
    before update on doacao
    for each row execute function set_atualizado_em();

create trigger trg_despesa_atualizado_em
    before update on despesa
    for each row execute function set_atualizado_em();

alter table doacao enable row level security;
alter table doacao force row level security;

alter table despesa enable row level security;
alter table despesa force row level security;

create policy doacao_leitura on doacao
    for select
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
    );

-- organizacao_esta_ativa() (0008): mesma regra de pessoa_atendida/vaga —
-- organização ainda pendente não grava dado operacional de verdade.
create policy doacao_insercao on doacao
    for insert
    with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
        and organizacao_esta_ativa()
    );

create policy doacao_atualizacao on doacao
    for update
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
        and organizacao_esta_ativa()
    );

create policy doacao_remocao on doacao
    for delete
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
    );

create policy despesa_leitura on despesa
    for select
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
    );

create policy despesa_insercao on despesa
    for insert
    with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
        and organizacao_esta_ativa()
    );

create policy despesa_atualizacao on despesa
    for update
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
        and organizacao_esta_ativa()
    );

create policy despesa_remocao on despesa
    for delete
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'financeiro_doacoes')
    );

grant select, insert, update, delete on doacao to app_runtime;
grant select, insert, update, delete on despesa to app_runtime;

commit;
