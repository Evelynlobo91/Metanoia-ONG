-- Issue #16: agenda de atendimentos (psicologia, jurídico, social).
--
-- Critério de aceite: "equipe técnica só visualiza atendimentos das
-- acolhidas sob sua responsabilidade" — conceito novo, que não existia até
-- aqui: hoje QUALQUER equipe_tecnica da organização enxerga TODAS as
-- pessoa_atendida igualmente (pessoa_atendida_leitura, 0005). `responsavel_id`
-- é o vínculo "esta pessoa é responsabilidade de qual membro da equipe" —
-- só ele é novo; o restante do acesso a pessoa_atendida continua como era.

begin;

alter table pessoa_atendida
    add column responsavel_id uuid references usuario(id);

-- `responsavel_id` é o que libera a agenda de uma pessoa para a equipe
-- técnica — se ela mesma pudesse gravar a coluna, bastaria se atribuir a
-- ficha de outra pessoa para ver seus atendimentos. A policy de UPDATE de
-- pessoa_atendida (0005) não distingue colunas, então a regra fica aqui:
-- só coordenação muda o responsável. Sessão sem papel (manutenção como
-- superusuário, fora da aplicação) não é bloqueada — a role de runtime sem
-- GUC já não enxerga linha nenhuma pela RLS.
create or replace function pessoa_atendida_responsavel_restrito() returns trigger as $$
begin
    if new.responsavel_id is distinct from old.responsavel_id
       and app_current_papel() is not null
       and app_current_papel() <> 'coordenacao_administracao' then
        raise exception 'apenas coordenacao_administracao pode alterar responsavel_id'
            using errcode = 'insufficient_privilege';
    end if;
    return new;
end;
$$ language plpgsql;

create trigger trg_pessoa_atendida_responsavel_restrito
    before update on pessoa_atendida
    for each row execute function pessoa_atendida_responsavel_restrito();

create table atendimento (
    id                  uuid primary key default gen_random_uuid(),
    organizacao_id      uuid not null references organizacao(id) on delete cascade,
    pessoa_atendida_id  uuid not null references pessoa_atendida(id) on delete cascade,
    tipo                text not null check (tipo in ('psicologia', 'juridico', 'social', 'outro')),
    data_hora           timestamptz not null,
    profissional_nome   text not null,
    -- "realizado" não existe de propósito: nenhum critério de aceite de #16
    -- pede marcar atendimento como realizado, só criação/edição/cancelamento.
    status              text not null default 'agendado' check (status in ('agendado', 'cancelado')),
    observacoes         text,
    criado_por          uuid references usuario(id),
    criado_em           timestamptz not null default now(),
    atualizado_em       timestamptz not null default now()
);

create index idx_atendimento_organizacao on atendimento (organizacao_id);
create index idx_atendimento_pessoa on atendimento (pessoa_atendida_id);
create index idx_atendimento_data_hora on atendimento (organizacao_id, data_hora);

create trigger trg_atendimento_atualizado_em
    before update on atendimento
    for each row execute function set_atualizado_em();

alter table atendimento enable row level security;
alter table atendimento force row level security;

-- Coordenação vê/gerencia toda a agenda da organização. Equipe técnica só
-- enxerga (e só cria/edita) atendimento de pessoa cujo responsavel_id seja
-- ela mesma — daí o EXISTS em vez de simplesmente checar o papel.
create policy atendimento_leitura on atendimento
    for select
    using (
        organizacao_id = app_current_organizacao_id()
        and (
            app_current_papel() = 'coordenacao_administracao'
            or (
                app_current_papel() = 'equipe_tecnica'
                and exists (
                    select 1 from pessoa_atendida p
                     where p.id = atendimento.pessoa_atendida_id
                       and p.responsavel_id = app_current_usuario_id()
                )
            )
        )
    );

create policy atendimento_insercao on atendimento
    for insert
    with check (
        organizacao_id = app_current_organizacao_id()
        and organizacao_esta_ativa()
        and (
            app_current_papel() = 'coordenacao_administracao'
            or (
                app_current_papel() = 'equipe_tecnica'
                and exists (
                    select 1 from pessoa_atendida p
                     where p.id = atendimento.pessoa_atendida_id
                       and p.responsavel_id = app_current_usuario_id()
                )
            )
        )
    );

create policy atendimento_atualizacao on atendimento
    for update
    using (
        organizacao_id = app_current_organizacao_id()
        and organizacao_esta_ativa()
        and (
            app_current_papel() = 'coordenacao_administracao'
            or (
                app_current_papel() = 'equipe_tecnica'
                and exists (
                    select 1 from pessoa_atendida p
                     where p.id = atendimento.pessoa_atendida_id
                       and p.responsavel_id = app_current_usuario_id()
                )
            )
        )
    );

grant select, insert, update on atendimento to app_runtime;

commit;
