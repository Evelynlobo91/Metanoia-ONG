-- Issues #39 e #40: resolução de organização por subdomínio (ADR 0001, seção 2).
--
-- `<slug>.metanoia.app` precisa mostrar o nome e o logo da ONG ANTES do login,
-- e o login feito nesse subdomínio só pode aceitar contas daquela ONG. Nenhuma
-- das duas roles envolvidas enxerga `organizacao` sem contexto de tenant:
-- app_runtime está sujeita à RLS e app_auth_service só vê `usuario`.
--
-- Por isso, uma função SECURITY DEFINER estreita, no mesmo padrão de
-- organizacao_marca_publica (0011): devolve só id, nome e se há logo/capa,
-- e só para organização `ativa`. Uma organização pendente (e-mail não
-- confirmado) não "existe" para o público.

begin;

create function organizacao_publica_por_slug(p_slug text)
returns table(id uuid, nome text, tem_logo boolean, tem_capa boolean)
language sql
stable
security definer
set search_path = public
as $$
    select id, nome, logo_dados is not null, capa_dados is not null
      from organizacao
     where slug = p_slug
       and status = 'ativa';
$$;

revoke all on function organizacao_publica_por_slug(text) from public;
grant execute on function organizacao_publica_por_slug(text) to app_runtime, app_auth_service;

commit;
