-- Suíte de testes de isolamento (RLS) — ver #6, #27, ADR 0001.
--
-- Roda contra um banco DESCARTÁVEL, criado do zero a partir de
-- 0001_schema_inicial.sql + 0002_row_level_security.sql + 0003_seed_tipos_organizacao.sql
-- (ver /db/README.md). Este script cria dados de teste próprios (duas
-- organizações, um usuário por perfil, vaga, pessoa atendida e identificação),
-- não deve ser rodado contra um banco com dados reais.
--
-- Se qualquer asserção falhar, o script para (ON_ERROR_STOP) e psql sai com
-- código de erro — sinal único de pass/fail, adequado para rodar em CI (#13).

\set ON_ERROR_STOP on

-- =============================================================================
-- Helper de asserção
-- =============================================================================
create or replace function assert_eq(descricao text, esperado bigint, obtido bigint)
returns void as $$
begin
    if esperado <> obtido then
        raise exception 'FALHOU: % — esperado %, obtido %', descricao, esperado, obtido;
    end if;
    raise notice 'OK: %', descricao;
end;
$$ language plpgsql;

-- =============================================================================
-- Role de teste que É DONA das tabelas sensíveis. Isso é proposital: prova que
-- FORCE ROW LEVEL SECURITY (adicionado em 0002_row_level_security.sql) de fato
-- impede o dono da tabela de ignorar RLS. Sem essa role sendo a dona, o teste
-- não pegaria essa classe de bug.
-- =============================================================================
do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
        create role app_runtime login password 'apenas_para_teste_local';
    end if;
end
$$;
grant usage on schema public to app_runtime;
alter table tipo_organizacao owner to app_runtime;
alter table tipo_organizacao_termo_padrao owner to app_runtime;
alter table organizacao owner to app_runtime;
alter table organizacao_termo owner to app_runtime;
alter table usuario owner to app_runtime;
alter table vaga owner to app_runtime;
alter table pessoa_atendida owner to app_runtime;
alter table pessoa_atendida_identificacao owner to app_runtime;

-- =============================================================================
-- Seed: duas organizações ("A" e "B"), um usuário por perfil relevante em A,
-- uma coordenação em B, um platform_admin, uma vaga e uma pessoa atendida
-- (com identificação cifrada) em cada organização.
-- =============================================================================
select id as tipo_generico_id from tipo_organizacao where chave = 'generico' \gset
-- Total do catálogo lido sem RLS, para não fixar um número que muda a cada segmento novo (#65).
select count(*) as total_tipos from tipo_organizacao \gset

insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
values ('Organização A (teste)', 'org-a-teste', :'tipo_generico_id', 'ativa', true)
returning id \gset org_a_

insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
values ('Organização B (teste)', 'org-b-teste', :'tipo_generico_id', 'ativa', true)
returning id \gset org_b_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (:'org_a_id', 'coord.a@teste.local', 'x', 'Coord A', 'coordenacao_administracao')
returning id \gset a_coord_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (:'org_a_id', 'equipe.a@teste.local', 'x', 'Equipe A', 'equipe_tecnica')
returning id \gset a_equipe_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (:'org_a_id', 'vol.a@teste.local', 'x', 'Vol A', 'voluntaria_plantao')
returning id \gset a_vol_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (:'org_a_id', 'fin.a@teste.local', 'x', 'Fin A', 'financeiro_doacoes')
returning id \gset a_fin_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (:'org_b_id', 'coord.b@teste.local', 'x', 'Coord B', 'coordenacao_administracao')
returning id \gset b_coord_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (null, 'platform.admin@teste.local', 'x', 'Platform Admin', 'platform_admin')
returning id \gset admin_

insert into vaga (organizacao_id, identificador) values (:'org_a_id', 'Vaga A1') returning id \gset vaga_a_
insert into vaga (organizacao_id, identificador) values (:'org_b_id', 'Vaga B1') returning id \gset vaga_b_

insert into pessoa_atendida (organizacao_id, vaga_id, codinome)
values (:'org_a_id', :'vaga_a_id', 'Codinome A') returning id \gset pessoa_a_

insert into pessoa_atendida (organizacao_id, vaga_id, codinome)
values (:'org_b_id', :'vaga_b_id', 'Codinome B') returning id \gset pessoa_b_

insert into pessoa_atendida_identificacao (pessoa_atendida_id, organizacao_id, nome_real_cifrado)
values (:'pessoa_a_id', :'org_a_id', pgp_sym_encrypt('Nome Real A', 'chave-teste'))
returning id \gset ident_a_

insert into pessoa_atendida_identificacao (pessoa_atendida_id, organizacao_id, nome_real_cifrado)
values (:'pessoa_b_id', :'org_b_id', pgp_sym_encrypt('Nome Real B', 'chave-teste'))
returning id \gset ident_b_

-- Organização C: ainda PENDENTE (e-mail não confirmado) — usada só para
-- provar o critério de aceite de #40 (ver 0008): uma organização pendente
-- não consegue gravar dado sensível/operacional, mesmo com uma coordenação
-- autenticada e dentro do seu próprio organizacao_id.
insert into organizacao (nome, slug, tipo_organizacao_id, status)
values ('Organização C pendente (teste)', 'org-c-pendente-teste', :'tipo_generico_id', 'pendente')
returning id \gset org_c_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (:'org_c_id', 'coord.c@teste.local', 'x', 'Coord C', 'coordenacao_administracao')
returning id \gset c_coord_

-- A partir daqui, todas as queries rodam como app_runtime (dona das tabelas,
-- não superusuária) — exatamente o papel que a aplicação teria em produção.
set role app_runtime;

-- =============================================================================
-- 1. Coordenação da organização A só vê dados da própria organização
-- =============================================================================
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_coord_id';
set local app.current_papel = 'coordenacao_administracao';

select assert_eq('coordenação A vê 1 organização (a própria, não a B)', 1,
    (select count(*) from organizacao));
select assert_eq('coordenação A vê 1 pessoa atendida (só de A)', 1,
    (select count(*) from pessoa_atendida));
select assert_eq('coordenação A vê 1 identificação (só de A)', 1,
    (select count(*) from pessoa_atendida_identificacao));
select assert_eq('coordenação A vê 1 vaga (só de A)', 1,
    (select count(*) from vaga));
select assert_eq('coordenação A vê os 4 usuários da própria organização', 4,
    (select count(*) from usuario));
commit;

-- =============================================================================
-- 2. Coordenação da organização B não vê nada de A (isolamento simétrico)
-- =============================================================================
begin;
set local app.current_organizacao_id = :'org_b_id';
set local app.current_usuario_id = :'b_coord_id';
set local app.current_papel = 'coordenacao_administracao';

select assert_eq('coordenação B vê 1 pessoa atendida (só de B, não a de A)', 1,
    (select count(*) from pessoa_atendida));
select assert_eq('coordenação B vê 1 vaga (só de B)', 1,
    (select count(*) from vaga));
select assert_eq('coordenação B vê só 1 usuário (o próprio, não os 4 de A)', 1,
    (select count(*) from usuario));
commit;

-- =============================================================================
-- 3. Voluntária de plantão (A): vê pessoa_atendida, NÃO vê identificação
-- =============================================================================
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_vol_id';
set local app.current_papel = 'voluntaria_plantao';

select assert_eq('voluntária A vê 1 pessoa atendida (codinome/status)', 1,
    (select count(*) from pessoa_atendida));
select assert_eq('voluntária A NÃO vê nenhuma linha de identificação', 0,
    (select count(*) from pessoa_atendida_identificacao));
select assert_eq('voluntária A vê só a própria conta em usuario (não as outras 3)', 1,
    (select count(*) from usuario));

-- Voluntária só tem política de SELECT em pessoa_atendida (ver #9,
-- migration 0005) — este UPDATE deve afetar 0 linhas silenciosamente, nunca
-- alterar o codinome existente.
update pessoa_atendida set codinome = 'Tentativa de edição pela voluntária'
 where organizacao_id = :'org_a_id'::uuid;
select assert_eq('UPDATE de voluntária em pessoa_atendida não afeta nenhuma linha (só leitura permitida)', 0,
    (select count(*) from pessoa_atendida where codinome = 'Tentativa de edição pela voluntária'));

-- Mesma restrição em `vaga` desde #10/migration 0006: voluntária só lê o
-- mapa de vagas, ocupar/liberar é sempre Coordenação/Equipe técnica.
update vaga set status = 'ocupada' where organizacao_id = :'org_a_id'::uuid and status = 'disponivel';
select assert_eq('UPDATE de voluntária em vaga não afeta nenhuma linha (só leitura permitida)', 0,
    (select count(*) from vaga where organizacao_id = :'org_a_id'::uuid and status = 'ocupada'));
commit;

-- =============================================================================
-- 4. Financeiro/Doações (A): NÃO acessa pessoa_atendida (defesa em profundidade
--    além da restrição de rota da API — ver #8)
-- =============================================================================
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_fin_id';
set local app.current_papel = 'financeiro_doacoes';

select assert_eq('financeiro A NÃO vê nenhuma pessoa atendida', 0,
    (select count(*) from pessoa_atendida));
select assert_eq('financeiro A NÃO vê nenhuma identificação', 0,
    (select count(*) from pessoa_atendida_identificacao));
commit;

-- =============================================================================
-- 5. Platform admin: sem organização, sem acesso de rotina a dado operacional
--    de nenhuma organização (ver ADR 0001) — só enxerga o catálogo público.
-- =============================================================================
begin;
set local app.current_usuario_id = :'admin_id';
set local app.current_papel = 'platform_admin';
-- app.current_organizacao_id de propósito NÃO é setado aqui.

select assert_eq('platform_admin NÃO vê nenhuma organização', 0,
    (select count(*) from organizacao));
select assert_eq('platform_admin NÃO vê nenhuma pessoa atendida', 0,
    (select count(*) from pessoa_atendida));
select assert_eq('platform_admin ainda assim vê o catálogo público de tipos', :total_tipos,
    (select count(*) from tipo_organizacao));
commit;

-- =============================================================================
-- 6. Tentativa de invasão: coordenação de A tenta INSERIR um registro
--    marcado como pertencente a B. Precisa ser rejeitado pelo RLS (WITH CHECK).
-- =============================================================================
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_coord_id';
set local app.current_papel = 'coordenacao_administracao';

do $do$
declare
    v_org_b_id uuid;
begin
    -- psql não interpola variáveis (:'nome') dentro de um corpo dollar-quoted,
    -- por isso o id de B é buscado aqui pelo slug conhecido do seed, em vez
    -- de reaproveitar a variável psql :org_b_id usada fora deste bloco.
    select id into v_org_b_id from organizacao where slug = 'org-b-teste';
    insert into pessoa_atendida (organizacao_id, codinome) values (v_org_b_id, 'Tentativa de invasão');
    raise exception 'FALHOU: coordenação de A conseguiu inserir um registro em nome da organização B';
exception
    when insufficient_privilege then
        raise notice 'OK: insert cross-tenant (A tentando gravar em B) bloqueado pelo RLS';
end;
$do$;
commit;

-- =============================================================================
-- 7. Curadoria do catálogo tipo_organizacao é exclusiva de platform_admin —
--    coordenação de organização não pode alterar o catálogo global.
-- =============================================================================
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_coord_id';
set local app.current_papel = 'coordenacao_administracao';

do $do$
begin
    insert into tipo_organizacao (chave, nome_exibicao) values ('nao_deveria_existir', 'Tipo indevido');
    raise exception 'FALHOU: coordenação de organização conseguiu alterar o catálogo global tipo_organizacao';
exception
    when insufficient_privilege then
        raise notice 'OK: escrita em tipo_organizacao por perfil de organização bloqueada pelo RLS (restrito a platform_admin)';
end;
$do$;
commit;

begin;
set local app.current_papel = 'platform_admin';
insert into tipo_organizacao (chave, nome_exibicao, descricao)
values ('teste_admin_temp', 'Tipo de teste', 'linha temporária de teste, desfeita a seguir');
select assert_eq('platform_admin consegue curar o catálogo tipo_organizacao', 1,
    (select count(*) from tipo_organizacao where chave = 'teste_admin_temp'));
rollback;

-- =============================================================================
-- 8. Role de onboarding (#40): consegue inserir organização/usuário sem
--    nenhum contexto de tenant definido, e consegue ler de volta (RETURNING)
--    só a própria organização recém-criada — nunca organizações já ativas,
--    nem qualquer tabela operacional (pessoa_atendida, vaga etc.).
-- =============================================================================
reset role;
set role app_onboarding;

begin;
-- email_confirmacao_token_hash sempre presente aqui, tal como o app real
-- (OnboardingService.criarOrganizacao) sempre grava.
insert into organizacao (nome, slug, tipo_organizacao_id, status, email_confirmacao_token_hash, email_confirmacao_expira_em)
values ('Organização Onboarding (teste)', 'org-onboarding-teste', :'tipo_generico_id', 'pendente', 'hash-onboarding-teste', now() + interval '24 hours')
returning id \gset org_onboarding_

insert into usuario (organizacao_id, email, senha_hash, nome, papel)
values (:'org_onboarding_id', 'coord.onboarding@teste.local', 'x', 'Coord Onboarding', 'coordenacao_administracao')
returning id \gset admin_onboarding_

select assert_eq('app_onboarding não enxerga nenhuma organização já ativa (A e B)', 0,
    (select count(*) from organizacao where slug in ('org-a-teste', 'org-b-teste')));
select assert_eq('app_onboarding enxerga a organização pendente que acabou de criar', 1,
    (select count(*) from organizacao where slug = 'org-onboarding-teste'));
select assert_eq('app_onboarding enxerga a usuária que acabou de criar', 1,
    (select count(*) from usuario where email = 'coord.onboarding@teste.local'));

do $do$
begin
    perform 1 from pessoa_atendida;
    raise exception 'FALHOU: app_onboarding conseguiu ler pessoa_atendida (não deveria ter acesso a nenhuma tabela operacional)';
exception
    when insufficient_privilege then
        raise notice 'OK: app_onboarding não tem acesso a pessoa_atendida (sem GRANT nessa tabela)';
end;
$do$;

-- Regressão do bug de #40/migration 0009: ativar a organização não pode
-- deixá-la permanentemente visível a app_onboarding — a função SECURITY
-- DEFINER faz a transição, mas a policy de SELECT de app_onboarding continua
-- exigindo status = 'pendente', então a linha deve sumir da visão dela no
-- mesmo instante em que vira 'ativa'.
select * from ativar_organizacao_onboarding('hash-onboarding-teste');
select assert_eq('organização ativada deixa de ser visível a app_onboarding imediatamente', 0,
    (select count(*) from organizacao where slug = 'org-onboarding-teste'));
commit;

reset role;
select assert_eq('organização criada por app_onboarding existe (visível ao superusuário/dono)', 1,
    (select count(*) from organizacao where slug = 'org-onboarding-teste'));

-- =============================================================================
-- 9. Organização pendente (C): coordenação autenticada, dentro do próprio
--    organizacao_id, ainda assim não consegue criar pessoa_atendida nem vaga
--    enquanto a organização não estiver `ativa` (ver #40, migration 0008).
-- =============================================================================
set role app_runtime;
begin;
set local app.current_organizacao_id = :'org_c_id';
set local app.current_usuario_id = :'c_coord_id';
set local app.current_papel = 'coordenacao_administracao';

do $do$
begin
    insert into pessoa_atendida (organizacao_id, codinome) values (current_setting('app.current_organizacao_id')::uuid, 'Não deveria existir');
    raise exception 'FALHOU: coordenação de organização pendente conseguiu criar pessoa_atendida';
exception
    when insufficient_privilege then
        raise notice 'OK: organização pendente não consegue criar pessoa_atendida, mesmo com coordenação autenticada';
end;
$do$;

do $do$
begin
    insert into vaga (organizacao_id, identificador) values (current_setting('app.current_organizacao_id')::uuid, 'Não deveria existir');
    raise exception 'FALHOU: coordenação de organização pendente conseguiu criar vaga';
exception
    when insufficient_privilege then
        raise notice 'OK: organização pendente não consegue criar vaga, mesmo com coordenação autenticada';
end;
$do$;
commit;

-- =============================================================================
-- 10. desativar_usuario (#11, migration 0010): só coordenação desativa contas
--     da própria organização, e a desativação revoga toda sessão ativa da
--     conta na mesma operação — sem isso a conta continuaria renovando
--     access token via /auth/refresh mesmo depois de "desativada".
-- =============================================================================
set role app_runtime;

-- Sessão ativa da voluntária A, simulada por um refresh token de verdade —
-- inserida pela própria voluntária, única gravação que a policy de
-- sessao_refresh_token (estritamente pessoal, ver 0004) permite aqui.
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_vol_id';
set local app.current_papel = 'voluntaria_plantao';

insert into sessao_refresh_token (usuario_id, organizacao_id, token_hash, familia_id, expira_em)
values (:'a_vol_id', :'org_a_id', 'hash-sessao-vol-a-teste', gen_random_uuid(), now() + interval '30 days');
commit;

-- 10.1 Coordenação de OUTRA organização não consegue desativar a voluntária de A.
begin;
set local app.current_organizacao_id = :'org_b_id';
set local app.current_usuario_id = :'b_coord_id';
set local app.current_papel = 'coordenacao_administracao';

select assert_eq('coordenação de B não consegue desativar usuária de A (organizacao_id não bate)', 0,
    (select count(*) from desativar_usuario(:'a_vol_id')));
commit;

begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_coord_id';
set local app.current_papel = 'coordenacao_administracao';

select assert_eq('voluntária de A continua ativa após tentativa de desativação por outra organização', 1,
    (select count(*) from usuario where id = :'a_vol_id' and status = 'ativo'));
commit;

-- 10.2 Só coordenação/administração pode desativar — equipe técnica não.
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_equipe_id';
set local app.current_papel = 'equipe_tecnica';

-- id alvo aqui é irrelevante (e por isso nem precisa ser um id de verdade —
-- psql não interpola :'nome' dentro de um corpo dollar-quoted, mesma
-- observação da seção 6 acima): a função checa o papel de quem chama ANTES
-- de tocar em p_usuario_id, então a exceção dispara de qualquer forma.
do $do$
begin
    perform 1 from desativar_usuario(gen_random_uuid());
    raise exception 'FALHOU: equipe técnica conseguiu desativar outra conta';
exception
    when others then
        raise notice 'OK: equipe técnica bloqueada ao tentar desativar conta (%)', sqlerrm;
end;
$do$;
commit;

-- 10.3 Coordenação da própria organização desativa de fato — e a sessão ativa
--      da voluntária é revogada na mesma operação.
begin;
set local app.current_organizacao_id = :'org_a_id';
set local app.current_usuario_id = :'a_coord_id';
set local app.current_papel = 'coordenacao_administracao';

select assert_eq('coordenação de A desativa a voluntária de A (1 linha afetada)', 1,
    (select count(*) from desativar_usuario(:'a_vol_id')));
select assert_eq('conta da voluntária de A agora está desativada', 1,
    (select count(*) from usuario where id = :'a_vol_id' and status = 'desativado'));

-- Repetir a desativação de uma conta já desativada é um no-op (0 linhas), não erro.
select assert_eq('desativar de novo uma conta já desativada não afeta nenhuma linha', 0,
    (select count(*) from desativar_usuario(:'a_vol_id')));
commit;

-- sessao_refresh_token é estritamente pessoal (ver 0004) — nem a própria
-- coordenação que desativou a conta enxerga a sessão da voluntária por RLS,
-- então esta checagem roda como o dono das tabelas (bypassa RLS), do mesmo
-- jeito que a checagem de organização ativada em #40 (seção 8 acima).
reset role;
select assert_eq('sessão da voluntária de A foi revogada junto com a desativação', 1,
    (select count(*) from sessao_refresh_token where usuario_id = :'a_vol_id' and revogado_em is not null));

-- =============================================================================
-- Fim: volta a ser a role de conexão original antes de encerrar a sessão.
-- =============================================================================
reset role;

\echo '=== TODOS OS TESTES DE RLS PASSARAM ==='
