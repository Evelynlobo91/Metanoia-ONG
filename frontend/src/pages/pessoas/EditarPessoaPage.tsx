import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';

export function EditarPessoaPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');
  const [codinome, setCodinome] = useState('');
  const [status, setStatus] = useState<'ativo' | 'desligado' | ''>('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setOk(false);
    setCarregando(true);
    try {
      await apiFetch(`/pessoas/${id}`, {
        method: 'PATCH',
        body: { codinome: codinome || undefined, status: status || undefined },
      });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao atualizar pessoa');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Editar {singular}</h1>
        {erro && <p className="erro">{erro}</p>}
        {ok && <p className="sucesso">Atualizado.</p>}
        <form onSubmit={enviar}>
          <label>
            Novo codinome (deixe vazio para manter)
            <input value={codinome} onChange={(e) => setCodinome(e.target.value)} />
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as any)}>
              <option value="">— manter —</option>
              <option value="ativo">Ativo</option>
              <option value="desligado">Desligado</option>
            </select>
          </label>
          <div className="rodape-form">
            <button type="submit" disabled={carregando}>{carregando ? 'Salvando…' : 'Salvar'}</button>
            <button type="button" className="secundario" onClick={() => navigate('/pessoas')}>Voltar</button>
          </div>
        </form>
        <p className="subtitulo" style={{ marginTop: 16 }}>
          <Link className="link-simples" to={`/pessoas/${id}/identificacao`}>Ver/editar dados de identificação →</Link>
        </p>
      </div>
    </div>
  );
}
