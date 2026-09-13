import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';

/** Bootstrap de MFA (#40): iniciar (gera segredo) e confirmar (valida um código) em uma única tela, por serem dois passos da mesma funcionalidade. */
export function ConfigurarMfaPage() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [segredo, setSegredo] = useState<{ segredo: string; otpauthUrl: string } | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function iniciar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      const resposta = await apiFetch<{ segredo: string; otpauthUrl: string }>('/auth/mfa/iniciar-configuracao', {
        method: 'POST',
        auth: false,
        body: { email, senha },
      });
      setSegredo(resposta);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao iniciar configuração de MFA');
    } finally {
      setCarregando(false);
    }
  }

  async function confirmar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch('/auth/mfa/confirmar-configuracao', { method: 'POST', auth: false, body: { email, senha, codigo } });
      setConfirmado(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao confirmar código MFA');
    } finally {
      setCarregando(false);
    }
  }

  if (confirmado) {
    return (
      <div className="pagina">
        <div className="cartao">
          <h1>MFA configurado</h1>
          <p className="sucesso">Pronto — use o código do seu aplicativo autenticador a partir de agora.</p>
          <Link className="link-simples" to="/login">Ir para o login →</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Configurar MFA</h1>
        <p className="subtitulo">Obrigatório para Coordenação/Administração antes do primeiro login.</p>
        {erro && <p className="erro">{erro}</p>}

        {!segredo ? (
          <form onSubmit={iniciar}>
            <label>
              E-mail
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              Senha
              <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
            </label>
            <button type="submit" disabled={carregando}>{carregando ? 'Gerando…' : 'Gerar segredo MFA'}</button>
          </form>
        ) : (
          <>
            <p>Adicione esta conta ao seu aplicativo autenticador (Google Authenticator, Authy, etc.):</p>
            <p><code>{segredo.segredo}</code></p>
            <p className="subtitulo">Ou use a URL: <code style={{ wordBreak: 'break-all' }}>{segredo.otpauthUrl}</code></p>
            <form onSubmit={confirmar}>
              <label>
                Código gerado pelo aplicativo
                <input value={codigo} onChange={(e) => setCodigo(e.target.value)} inputMode="numeric" required />
              </label>
              <button type="submit" disabled={carregando}>{carregando ? 'Confirmando…' : 'Confirmar código'}</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
