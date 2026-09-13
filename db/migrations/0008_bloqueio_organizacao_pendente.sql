-- Critério de aceite de #40: "organização em status=pendente não consegue
-- criar ficha de acolhimento/atendimento". As políticas de escrita de
-- pessoa_atendida/vaga (0005/0006) nunca checavam o status da organização,
-- só organizacao_id + papel — uma organização recém-criada (ainda com
-- e-mail não confirmado) já conseguiria gravar dado sensível de verdade
-- assim que a primeira usuária fizesse login. Este arquivo fecha essa
-- lacuna nas tabelas de dado sensível/operacional (não em `usuario` nem
-- `organizacao_termo`, que fazem parte do próprio fluxo de onboarding e
-- legitimamente podem ser configurados por uma organização ainda pendente).

begin;

create or replace function organizacao_esta_ativa() returns boolean as $$
    select exists (
        select 1 from organizacao
         where id = app_current_organizacao_id()
           and status = 'ativa'
    )
$$ language sql stable;

drop policy if exists pessoa_atendida_insercao on pessoa_atendida;
create policy pessoa_atendida_insercao on pessoa_atendida
    for insert
    with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica')
        and organizacao_esta_ativa()
    );

drop policy if exists pessoa_atendida_atualizacao on pessoa_atendida;
create policy pessoa_atendida_atualizacao on pessoa_atendida
    for update
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica')
        and organizacao_esta_ativa()
    );

drop policy if exists pessoa_atendida_identificacao_isolamento on pessoa_atendida_identificacao;
create policy pessoa_atendida_identificacao_isolamento on pessoa_atendida_identificacao
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica')
        and organizacao_esta_ativa()
    );

drop policy if exists vaga_insercao on vaga;
create policy vaga_insercao on vaga
    for insert
    with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
        and organizacao_esta_ativa()
    );

drop policy if exists vaga_atualizacao on vaga;
create policy vaga_atualizacao on vaga
    for update
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica')
        and organizacao_esta_ativa()
    );

commit;
