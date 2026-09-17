import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { PAPEIS_ATRIBUIVEIS, ROTULOS_PAPEL, type PapelAtribuivel } from '../../lib/types';

export function EditarUsuarioPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [papel, setPapel] = useState<PapelAtribuivel | ''>('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [desativando, setDesativando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setOk(false);
    setCarregando(true);
    try {
      await apiFetch(`/usuarios/${id}`, {
        method: 'PATCH',
        body: { nome: nome || undefined, telefone: telefone || undefined, papel: papel || undefined },
      });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao atualizar conta');
    } finally {
      setCarregando(false);
    }
  }

  async function desativar() {
    setErro(null);
    setDesativando(true);
    try {
      await apiFetch(`/usuarios/${id}/desativar`, { method: 'POST' });
      navigate('/usuarios');
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao desativar conta');
      setDesativando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Editar conta</h1>
        {erro && <p className="erro">{erro}</p>}
        {ok && <p className="sucesso">Atualizado.</p>}
        <form onSubmit={enviar}>
          <label>
            Novo nome (deixe vazio para manter)
            <input value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label>
            Novo telefone (deixe vazio para manter)
            <input value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          </label>
          <label>
            Perfil de acesso
            <select value={papel} onChange={(e) => setPapel(e.target.value as PapelAtribuivel)}>
              <option value="">— manter —</option>
              {PAPEIS_ATRIBUIVEIS.map((p) => (
                <option key={p} value={p}>{ROTULOS_PAPEL[p]}</option>
              ))}
            </select>
          </label>
          <div className="rodape-form">
            <button type="submit" disabled={carregando}>{carregando ? 'Salvando…' : 'Salvar'}</button>
            <button type="button" className="secundario" onClick={() => navigate('/usuarios')}>Voltar</button>
          </div>
        </form>
        <p className="subtitulo" style={{ marginTop: 16 }}>
          Quando a pessoa deixa o movimento, desative a conta — o acesso (inclusive sessões já abertas) é revogado imediatamente.
        </p>
        <button className="secundario" onClick={desativar} disabled={desativando}>
          {desativando ? 'Desativando…' : 'Desativar conta'}
        </button>
      </div>
    </div>
  );
}
