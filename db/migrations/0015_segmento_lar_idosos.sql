-- Issue #65: segmento "Lar de idosos" no catálogo de tipos de organização.
--
-- A Metanoia é white label e a prospecção inclui lares de idosos, que até
-- aqui precisavam escolher "Genérico" e redigitar todos os termos. Os termos
-- abaixo são só sugestão: a organização continua podendo editar qualquer um
-- (ADR 0001, seção 3). Curadoria do catálogo é da plataforma.

begin;

with tipo as (
    insert into tipo_organizacao (chave, nome_exibicao, descricao) values
        ('lar_idosos', 'Lar de idosos',
         'Instituições de longa permanência e casas de acolhimento para pessoas idosas.')
    returning id
)
insert into tipo_organizacao_termo_padrao (tipo_organizacao_id, chave_termo, valor_padrao)
select tipo.id, termos.chave_termo, termos.valor_padrao
from tipo
cross join (values
    ('pessoa_atendida_singular', 'Residente'),
    ('pessoa_atendida_plural',   'Residentes'),
    ('vaga_singular',            'Quarto/leito'),
    ('vaga_plural',              'Quartos/leitos'),
    ('equipe_interna',           'Cuidadores e voluntários')
) as termos(chave_termo, valor_padrao);

commit;
