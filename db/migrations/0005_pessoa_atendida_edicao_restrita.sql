-- Corrige uma lacuna encontrada ao implementar #9: a política original de
-- `pessoa_atendida` (0002) não distinguia leitura de escrita — como definida,
-- a voluntária de plantão (que deveria só LER codinome/status, conforme a
-- matriz de acesso em /docs/modelo-dados.md) também poderia inserir/atualizar/
-- apagar fichas, porque `using (...)` sem `for select` se aplica a ALL.
--
-- Esta migration substitui a política única por três políticas separadas:
-- leitura (3 perfis) e escrita — insert/update — restrita a Coordenação e
-- Equipe técnica, alinhando o banco ao que a documentação sempre descreveu.

begin;

drop policy if exists pessoa_atendida_isolamento on pessoa_atendida;

create policy pessoa_atendida_leitura on pessoa_atendida
    for select
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao')
    );

create policy pessoa_atendida_insercao on pessoa_atendida
    for insert
    with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica')
    );

create policy pessoa_atendida_atualizacao on pessoa_atendida
    for update
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica')
    );

-- Sem política de DELETE, igual a `usuario` e pelo mesmo motivo: desligamento
-- é modelado como mudança de `status`, nunca como remoção de linha.

commit;
