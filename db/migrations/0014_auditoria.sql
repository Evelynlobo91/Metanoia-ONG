-- Issue #24: log de auditoria de acesso e alterações em dados sensíveis.
--
-- Desenho:
-- - ESCRITA (criação/atualização/exclusão) é registrada por trigger no
--   próprio banco, em toda tabela com dado de organização: nenhum caminho de
--   código, nem um esquecimento num service novo, escapa do registro.
-- - LEITURA não dispara trigger no Postgres; o backend chama
--   registrar_leitura() dentro da mesma transação de tenant (fichas,
--   identificação, atendimentos).
-- - Só NOMES de campo alterados, nunca valores: o log não pode virar uma
--   cópia paralela dos dados sensíveis que ele existe para proteger.
-- - Append-only: app_runtime não tem INSERT/UPDATE/DELETE na tabela, só
--   SELECT (e a RLS limita à coordenação da própria organização). Toda
--   escrita passa por funções SECURITY DEFINER que tiram autor/organização
--   das GUCs da sessão, sem aceitar esses valores como parâmetro. Um trigger
--   barra UPDATE/DELETE/TRUNCATE de qualquer um, inclusive do dono, fora da
--   função de expurgo por retenção.
-- - Retenção: 5 anos (prazo prescricional geral de reparação civil e de
--   pretensões ligadas à LGPD; ver docs/modelo-dados.md). O expurgo é feito
--   por expurgar_auditoria(), que a aplicação NÃO pode executar: roda na
--   manutenção agendada (#29/#35).
-- - Fora do modelo de ameaça: superusuário do cluster (pode desabilitar
--   trigger). Esse é o mesmo limite da RLS com FORCE e fica documentado no
--   ADR 0001.

begin;

create table auditoria (
    id              bigint generated always as identity primary key,
    organizacao_id  uuid references organizacao(id),
    usuario_id      uuid,
    papel           text,
    acao            text not null check (acao in ('leitura', 'criacao', 'atualizacao', 'exclusao')),
    recurso         text not null,
    recurso_id      uuid,
    campos          text[],
    detalhes        jsonb,
    criado_em       timestamptz not null default now()
);

create index idx_auditoria_org_data on auditoria (organizacao_id, criado_em desc);
create index idx_auditoria_recurso on auditoria (recurso, recurso_id);

alter table auditoria enable row level security;
alter table auditoria force row level security;

create policy auditoria_leitura on auditoria
    for select
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
    );

-- INSERT só via funções abaixo, que rodam como dono e passam pela policy
-- de inserção. Ela existe porque, com FORCE, nem o dono escreve sem policy.
create policy auditoria_insercao on auditoria
    for insert
    with check (true);

grant select on auditoria to app_runtime;

-- ---------------------------------------------------------------------------
-- Imutabilidade
-- ---------------------------------------------------------------------------
create or replace function auditoria_imutavel() returns trigger as $$
begin
    if tg_op = 'DELETE' and current_setting('app.expurgo_auditoria', true) = 'on' then
        return old;
    end if;
    raise exception 'auditoria é append-only: % não é permitido', tg_op
        using errcode = 'insufficient_privilege';
end;
$$ language plpgsql;

create trigger trg_auditoria_imutavel_linha
    before update or delete on auditoria
    for each row execute function auditoria_imutavel();

create trigger trg_auditoria_imutavel_truncate
    before truncate on auditoria
    for each statement execute function auditoria_imutavel();

create or replace function expurgar_auditoria(retencao interval default interval '5 years') returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
    removidas bigint;
begin
    if retencao < interval '5 years' then
        raise exception 'retenção mínima da auditoria é 5 anos';
    end if;
    perform set_config('app.expurgo_auditoria', 'on', true);
    delete from auditoria where criado_em < now() - retencao;
    get diagnostics removidas = row_count;
    perform set_config('app.expurgo_auditoria', 'off', true);
    return removidas;
end;
$$;

revoke all on function expurgar_auditoria(interval) from public;

-- ---------------------------------------------------------------------------
-- Registro de LEITURA (chamado pelo backend)
-- ---------------------------------------------------------------------------
create or replace function registrar_leitura(p_recurso text, p_recurso_id uuid, p_detalhes jsonb default null) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    -- Sem organização na sessão (ex.: platform_admin) não há o que auditar
    -- por organização: a leitura em si já é barrada pela RLS das tabelas.
    if app_current_organizacao_id() is null then
        return;
    end if;
    insert into auditoria (organizacao_id, usuario_id, papel, acao, recurso, recurso_id, detalhes)
    values (app_current_organizacao_id(), app_current_usuario_id(), app_current_papel(),
            'leitura', p_recurso, p_recurso_id, p_detalhes);
end;
$$;

revoke all on function registrar_leitura(text, uuid, jsonb) from public;
grant execute on function registrar_leitura(text, uuid, jsonb) to app_runtime;

-- ---------------------------------------------------------------------------
-- Registro de ESCRITA (trigger genérico)
-- ---------------------------------------------------------------------------
create or replace function auditar_escrita() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    linha     jsonb;
    anterior  jsonb;
    alterados text[];
    org       uuid;
begin
    linha := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

    if tg_op = 'UPDATE' then
        anterior := to_jsonb(old);
        select array_agg(chave order by chave) into alterados
          from jsonb_each(linha) as n(chave, valor)
         where n.valor is distinct from anterior -> n.chave
           and n.chave <> 'atualizado_em';
        -- UPDATE que não muda nada relevante (ex.: só o carimbo de tempo).
        if alterados is null then
            return null;
        end if;
    end if;

    org := coalesce(
        (linha ->> 'organizacao_id')::uuid,
        case when tg_table_name = 'organizacao' then (linha ->> 'id')::uuid end
    );

    insert into auditoria (organizacao_id, usuario_id, papel, acao, recurso, recurso_id, campos)
    values (
        org,
        app_current_usuario_id(),
        app_current_papel(),
        case tg_op when 'INSERT' then 'criacao' when 'UPDATE' then 'atualizacao' else 'exclusao' end,
        tg_table_name,
        -- A identificação pertence à ficha: grava o id da ficha, o mesmo que
        -- registrar_leitura() usa, para que o histórico da ficha mostre tanto
        -- quem leu quanto quem alterou esses dados.
        case when tg_table_name = 'pessoa_atendida_identificacao'
             then (linha ->> 'pessoa_atendida_id')::uuid
             else (linha ->> 'id')::uuid
        end,
        alterados
    );
    return null;
end;
$$;

revoke all on function auditar_escrita() from public;

do $$
declare
    tabela text;
begin
    foreach tabela in array array[
        'organizacao', 'organizacao_termo', 'usuario', 'pessoa_atendida',
        'pessoa_atendida_identificacao', 'vaga', 'atendimento', 'doacao', 'despesa'
    ] loop
        execute format(
            'create trigger trg_auditoria_escrita after insert or update or delete on %I
                 for each row execute function auditar_escrita()', tabela);
    end loop;
end;
$$;

commit;
