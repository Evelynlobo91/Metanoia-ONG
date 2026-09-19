import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { ROTULOS_TIPO_DOACAO, type TipoDoacao } from '../../lib/types';

const TIPOS: TipoDoacao[] = ['dinheiro', 'alimento', 'roupa', 'higiene', 'outro'];

export function NovaDoacaoPage() {
  const navigate = useNavigate();
  const [tipo, setTipo] = useState<TipoDoacao>('dinheiro');
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [doadorNome, setDoadorNome] = useState('');
  const [dataDoacao, setDataDoacao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch('/financeiro/doacoes', {
        method: 'POST',
        body: {
          tipo,
          valor: tipo === 'dinheiro' ? Number(valor) : undefined,
          descricao: tipo !== 'dinheiro' ? descricao : undefined,
          doadorNome: doadorNome || undefined,
          dataDoacao: dataDoacao || undefined,
          observacoes: observacoes || undefined,
        },
      });
      navigate('/financeiro/doacoes');
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao registrar doação');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Registrar doação</h1>
        {erro && <p className="erro">{erro}</p>}
        <form onSubmit={enviar}>
          <label>
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDoacao)}>
              {TIPOS.map((t) => (
                <option key={t} value={t}>{ROTULOS_TIPO_DOACAO[t]}</option>
              ))}
            </select>
          </label>
          {tipo === 'dinheiro' ? (
            <label>
              Valor (R$)
              <input type="number" min="0.01" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} required />
            </label>
          ) : (
            <label>
              O que foi doado
              <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder='ex.: "20kg de arroz"' required />
            </label>
          )}
          <label>
            Doador (opcional)
            <input value={doadorNome} onChange={(e) => setDoadorNome(e.target.value)} />
          </label>
          <label>
            Data (deixe vazio para hoje)
            <input type="date" value={dataDoacao} onChange={(e) => setDataDoacao(e.target.value)} />
          </label>
          <label>
            Observações
            <input value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
          </label>
          <button type="submit" disabled={carregando}>{carregando ? 'Registrando…' : 'Registrar doação'}</button>
        </form>
      </div>
    </div>
  );
}
