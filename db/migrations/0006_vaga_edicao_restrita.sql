-- Mesma correção da migration 0005, agora para `vaga` — encontrada
-- implementando #10. A política original (`vaga_isolamento`, 0002) não
-- distinguia leitura de escrita: qualquer um dos quatro perfis de
-- organização poderia inserir/atualizar vagas. Redesenhando #10, decidiu-se
-- que voluntária de plantão só VISUALIZA o mapa de vagas (ver issue #10);
-- ocupar/liberar uma vaga sempre passa por Coordenação/Equipe técnica, o
-- mesmo escopo de escrita de `pessoa_atendida` (#9) — evita a inconsistência
-- de uma role poder mudar `vaga.status` mas não `pessoa_atendida.vaga_id`
-- (que precisam mudar juntos na mesma transação).

begin;

drop policy if exists vaga_isolamento on vaga;

create policy vaga_leitura on vaga
    for select
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao')
    );

-- Criar um novo leito/vaga é decisão administrativa sobre o espaço físico.
create policy vaga_insercao on vaga
    for insert
    with check (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
    );

create policy vaga_atualizacao on vaga
    for update
    using (
        organizacao_id = app_current_organizacao_id()
        and app_current_papel() in ('coordenacao_administracao', 'equipe_tecnica')
    );

commit;
