-- Issue #11: desativar a conta de uma voluntária/equipe precisa revogar o
-- acesso imediatamente (critério de aceite), não só marcar status='desativado'.
--
-- A política usuario_update (0002) já deixa Coordenação/Administração
-- atualizar usuario.status de qualquer conta da própria organização — isso
-- sozinho bastaria para o UPDATE em si. O problema é sessao_refresh_token
-- (0004): sua única política (sessao_refresh_token_isolamento) restringe
-- leitura/escrita a `usuario_id = app_current_usuario_id()`, de propósito,
-- "sem exceção nem para coordenação" (ver comentário em 0004) — sessão é
-- estritamente pessoal. Sem revogar as sessões da conta desativada, ela
-- continuaria emitindo novos access tokens via /auth/refresh até o refresh
-- token expirar (30 dias).
--
-- Fix: mesma técnica de 0009 — função SECURITY DEFINER estreita, só para
-- esta transição. A autorização não vem de parâmetro (não dá pra confiar em
-- quem chama), e sim dos GUCs da sessão já validados pelo login/JWT: só
-- Coordenação/Administração executa, e só sobre uma conta `ativa` da própria
-- organização. Não alarga nenhuma policy existente.

begin;

create function desativar_usuario(p_usuario_id uuid)
returns table(id uuid, status text)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id uuid;
begin
    if app_current_papel() <> 'coordenacao_administracao' then
        raise exception 'apenas coordenação/administração pode desativar contas';
    end if;

    update usuario u
       set status = 'desativado',
           atualizado_em = now()
     where u.id = p_usuario_id
       and u.organizacao_id = app_current_organizacao_id()
       and u.status = 'ativo'
    returning u.id into v_id;

    if v_id is null then
        return;
    end if;

    update sessao_refresh_token
       set revogado_em = now()
     where usuario_id = v_id
       and revogado_em is null;

    return query select v_id, 'desativado'::text;
end;
$$;

revoke all on function desativar_usuario(uuid) from public;
grant execute on function desativar_usuario(uuid) to app_runtime;

commit;
