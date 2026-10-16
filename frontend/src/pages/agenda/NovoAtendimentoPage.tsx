import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import type { Pessoa } from '../../lib/types';
import { AtendimentoForm, type ValoresAtendimento } from './AtendimentoForm';
import { inputLocalParaIso } from './datas';

const VALORES_INICIAIS: ValoresAtendimento = {
  pessoaId: '',
  tipo: 'psicologia',
  dataHoraLocal: '',
  profissionalNome: '',
  observacoes: '',
};

export function NovoAtendimentoPage() {
  const navigate = useNavigate();
  const { identidade } = useAuth();
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Equipe técnica só pode agendar para quem está sob sua responsabilidade —
  // filtrar aqui é só conveniência de UX; quem garante é o backend (403) e a
  // RLS de `atendimento` (migration 0013).
  useEffect(() => {
    apiFetch<Pessoa[]>('/pessoas')
      .then((todas) => {
        const ativas = todas.filter((p) => p.status === 'ativo');
        setPessoas(
          identidade?.papel === 'equipe_tecnica' ? ativas.filter((p) => p.responsavel_id === identidade.usuarioId) : ativas,
        );
      })
      .catch((e) => setErro(e instanceof ApiError ? e.message : 'Erro ao carregar a lista de pessoas'));
  }, [identidade]);

  async function enviar(valores: ValoresAtendimento) {
    setErro(null);
    setEnviando(true);
    try {
      await apiFetch('/atendimentos', {
        method: 'POST',
        body: {
          pessoaId: valores.pessoaId,
          tipo: valores.tipo,
          dataHora: inputLocalParaIso(valores.dataHoraLocal),
          profissionalNome: valores.profissionalNome,
          observacoes: valores.observacoes || undefined,
        },
      });
      navigate('/agenda');
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao agendar atendimento');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Agendar atendimento</h1>
        {erro && <p className="erro">{erro}</p>}
        {pessoas === null ? (
          !erro && <p>Carregando…</p>
        ) : pessoas.length === 0 ? (
          <p className="subtitulo">
            {identidade?.papel === 'equipe_tecnica'
              ? 'Nenhuma ficha está sob sua responsabilidade ainda. A coordenação define a responsável na edição da ficha.'
              : 'Nenhuma ficha ativa cadastrada ainda.'}
          </p>
        ) : (
          <AtendimentoForm
            valoresIniciais={VALORES_INICIAIS}
            pessoas={pessoas}
            rotuloPessoa={singular}
            rotuloEnviar="Agendar"
            enviando={enviando}
            onEnviar={enviar}
            onVoltar={() => navigate('/agenda')}
          />
        )}
      </div>
    </div>
  );
}
