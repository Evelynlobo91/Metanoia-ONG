import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';

/** Tela 2 do onboarding (#40): confirma o e-mail com o token recebido (por ora, mostrado na tela anterior). */
export function VerificarEmailPage() {
  const [token, setToken] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch('/organizacoes/verificar-email', { method: 'POST', auth: false, body: { token } });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao verificar e-mail');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Verificar e-mail</h1>
        <p className="subtitulo">Cole o token de confirmação recebido ao criar a organização.</p>
        {erro && <p className="erro">{erro}</p>}
        {ok ? (
          <>
            <p className="sucesso">E-mail confirmado — organização ativa.</p>
            <p>Antes de entrar, configure o MFA (obrigatório para Coordenação/Administração).</p>
            <Link className="link-simples" to="/mfa/configurar">Configurar MFA →</Link>
          </>
        ) : (
          <form onSubmit={enviar}>
            <label>
              Token de confirmação
              <input value={token} onChange={(e) => setToken(e.target.value)} required />
            </label>
            <button type="submit" disabled={carregando}>{carregando ? 'Verificando…' : 'Confirmar e-mail'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
