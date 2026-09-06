-- Seed do catálogo de tipos de organização e termos padrão — ver #2, critério
-- de aceite "pelo menos dois tipos de exemplo preenchidos", e /docs/modelo-dados.md.
-- Curadoria deste catálogo é responsabilidade de Platform Admin (ADR 0001) —
-- em produção, inserir via a mesma rota/RBAC de platform_admin, não à mão.

begin;

with tipos as (
    insert into tipo_organizacao (chave, nome_exibicao, descricao) values
        ('violencia_domestica', 'Acolhimento — violência doméstica',
         'Organizações que oferecem abrigo e acompanhamento a mulheres em situação de violência doméstica.'),
        ('protecao_animal', 'Proteção animal',
         'Organizações de resgate, cuidado e adoção de animais.'),
        ('generico', 'Genérico / outro',
         'Qualquer organização cujo tipo de atuação não se encaixa nos catálogos acima.')
    returning id, chave
)
insert into tipo_organizacao_termo_padrao (tipo_organizacao_id, chave_termo, valor_padrao)
select id, chave_termo, valor_padrao
from tipos
join (values
    ('violencia_domestica', 'pessoa_atendida_singular', 'Acolhida'),
    ('violencia_domestica', 'pessoa_atendida_plural',   'Acolhidas'),
    ('violencia_domestica', 'vaga_singular',            'Vaga/leito'),
    ('violencia_domestica', 'vaga_plural',              'Vagas/leitos'),
    ('violencia_domestica', 'equipe_interna',           'Voluntárias'),

    ('protecao_animal', 'pessoa_atendida_singular', 'Animal resgatado'),
    ('protecao_animal', 'pessoa_atendida_plural',   'Animais resgatados'),
    ('protecao_animal', 'vaga_singular',            'Baia/gaiola'),
    ('protecao_animal', 'vaga_plural',              'Baias/gaiolas'),
    ('protecao_animal', 'equipe_interna',           'Voluntárias'),

    ('generico', 'pessoa_atendida_singular', 'Beneficiário'),
    ('generico', 'pessoa_atendida_plural',   'Beneficiários'),
    ('generico', 'vaga_singular',            'Vaga'),
    ('generico', 'vaga_plural',              'Vagas'),
    ('generico', 'equipe_interna',           'Equipe')
) as termos(chave, chave_termo, valor_padrao)
    on termos.chave = tipos.chave;

commit;
