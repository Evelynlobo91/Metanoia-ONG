import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import type { Atendimento } from '../../lib/types';
import { AtendimentoForm, type ValoresAtendimento } from './AtendimentoForm';
import { inputLocalParaIso, isoParaInputLocal } from './datas';

export function EditarAtendimentoPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');
  const [atendimento, setAtendimento] = useState<Atendimento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    apiFetch<Atendimento>(`/atendimentos/${id}`)
      .then(setAtendimento)
      .catch((e) => setErro(e instanceof ApiError ? e.message : 'Erro ao carregar atendimento'));
  }, [id]);

  async function enviar(valores: ValoresAtendimento) {
    setErro(null);
    setEnviando(true);
    try {
      await apiFetch(`/atendimentos/${id}`, {
        method: 'PATCH',
        body: {
          tipo: valores.tipo,
          dataHora: inputLocalParaIso(valores.dataHoraLocal),
          profissionalNome: valores.profissionalNome,
          observacoes: valores.observacoes,
        },
      });
      navigate('/agenda');
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao salvar atendimento');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Editar atendimento</h1>
        {erro && <p className="erro">{erro}</p>}
        {atendimento?.status === 'cancelado' && <p className="subtitulo">Este atendimento foi cancelado e não pode mais ser editado.</p>}
        {atendimento === null ? (
          !erro && <p>Carregando…</p>
        ) : (
          atendimento.status === 'agendado' && (
            <AtendimentoForm
              valoresIniciais={{
                pessoaId: atendimento.pessoa_atendida_id,
                tipo: atendimento.tipo,
                dataHoraLocal: isoParaInputLocal(atendimento.data_hora),
                profissionalNome: atendimento.profissional_nome,
                observacoes: atendimento.observacoes ?? '',
              }}
              pessoas={null}
              pessoaCodinome={atendimento.pessoa_codinome}
              rotuloPessoa={singular}
              rotuloEnviar="Salvar"
              enviando={enviando}
              onEnviar={enviar}
              onVoltar={() => navigate('/agenda')}
            />
          )
        )}
      </div>
    </div>
  );
}
