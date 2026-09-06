-- Roles de aplicação — rodar UMA VEZ por cluster/ambiente, ANTES das
-- migrations em /db/migrations/ (elas fazem ALTER TABLE ... OWNER TO e GRANT
-- referenciando estas roles). Ver ADR 0001 (menor privilégio) e nota no fim
-- de 0002_row_level_security.sql / topo de 0004_autenticacao.sql.
--
-- As senhas abaixo são placeholders de desenvolvimento local. Em qualquer
-- ambiente real: gerar senha forte por ambiente e injetar via secret manager
-- (variável de ambiente DATABASE_URL_*), nunca versionar credencial real
-- neste arquivo — issue #32.

do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
        create role app_runtime login password 'apenas_para_teste_local';
    end if;
    if not exists (select 1 from pg_roles where rolname = 'app_auth_service') then
        create role app_auth_service login password 'apenas_para_teste_local';
    end if;
    if not exists (select 1 from pg_roles where rolname = 'app_onboarding') then
        create role app_onboarding login password 'apenas_para_teste_local';
    end if;
end
$$;
