import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { PAPEIS_ATRIBUIVEIS, ROTULOS_PAPEL, type PapelAtribuivel } from '../../lib/types';

export function NovoUsuarioPage() {
  const navigate = useNavigate();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [senha, setSenha] = useState('');
  const [papel, setPapel] = useState<PapelAtribuivel>('voluntaria_plantao');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch('/usuarios', {
        method: 'POST',
        body: { nome, email, senha, papel, telefone: telefone || undefined },
      });
      navigate('/usuarios');
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao cadastrar conta');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Nova voluntária/membro da equipe</h1>
        <p className="subtitulo">A senha definida aqui é a senha inicial da conta — a pessoa pode trocá-la depois de entrar.</p>
        {erro && <p className="erro">{erro}</p>}
        <form onSubmit={enviar}>
          <label>
            Nome
            <input value={nome} onChange={(e) => setNome(e.target.value)} required />
          </label>
          <label>
            E-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            Telefone (opcional)
            <input value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          </label>
          <label>
            Senha inicial
            <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
          </label>
          <label>
            Perfil de acesso
            <select value={papel} onChange={(e) => setPapel(e.target.value as PapelAtribuivel)}>
              {PAPEIS_ATRIBUIVEIS.map((p) => (
                <option key={p} value={p}>{ROTULOS_PAPEL[p]}</option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={carregando}>{carregando ? 'Cadastrando…' : 'Cadastrar conta'}</button>
        </form>
      </div>
    </div>
  );
}
