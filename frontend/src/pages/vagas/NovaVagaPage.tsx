import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';

export function NovaVagaPage() {
  const navigate = useNavigate();
  const singular = useTermo('vaga_singular', 'Vaga');
  const [identificador, setIdentificador] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch('/vagas', { method: 'POST', body: { identificador } });
      navigate('/vagas');
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao cadastrar vaga');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Cadastrar {singular.toLowerCase()}</h1>
        <p className="subtitulo">Identificador do leito/espaço físico (ex.: "Quarto 2 - Cama B").</p>
        {erro && <p className="erro">{erro}</p>}
        <form onSubmit={enviar}>
          <label>
            Identificador
            <input value={identificador} onChange={(e) => setIdentificador(e.target.value)} required />
          </label>
          <button type="submit" disabled={carregando}>{carregando ? 'Cadastrando…' : 'Cadastrar vaga'}</button>
        </form>
      </div>
    </div>
  );
}
