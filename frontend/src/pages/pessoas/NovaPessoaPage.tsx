import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';

export function NovaPessoaPage() {
  const navigate = useNavigate();
  const [codinome, setCodinome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      const pessoa = await apiFetch<{ id: string }>('/pessoas', { method: 'POST', body: { codinome } });
      navigate(`/pessoas/${pessoa.id}/identificacao`);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao cadastrar pessoa');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Cadastrar {singular}</h1>
        <p className="subtitulo">Use um codinome — os dados de identificação são cadastrados em seguida, cifrados.</p>
        {erro && <p className="erro">{erro}</p>}
        <form onSubmit={enviar}>
          <label>
            Codinome
            <input value={codinome} onChange={(e) => setCodinome(e.target.value)} required />
          </label>
          <button type="submit" disabled={carregando}>{carregando ? 'Cadastrando…' : 'Cadastrar'}</button>
        </form>
      </div>
    </div>
  );
}
