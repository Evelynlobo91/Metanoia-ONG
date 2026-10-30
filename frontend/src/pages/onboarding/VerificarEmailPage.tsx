import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';

/**
 * Tela 2 do onboarding (#40): aberta pelo link do e-mail de confirmação
 * (`/onboarding/verificar-email?token=...`) e confirma sozinha. O campo
 * manual continua para quem copiar só o código do e-mail.
 */
export function VerificarEmailPage() {
  const [parametros, setParametros] = useSearchParams();
  const [tokenDoLink] = useState(() => parametros.get('token') ?? '');
  const [token, setToken] = useState(tokenDoLink);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const jaConfirmouDoLink = useRef(false);

  async function confirmar(valor: string) {
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch('/organizacoes/verificar-email', { method: 'POST', auth: false, body: { token: valor } });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao verificar e-mail');
    } finally {
      setCarregando(false);
    }
  }

  // Confirma uma única vez ao abrir pelo link (o StrictMode monta duas vezes em dev).
  useEffect(() => {
    if (tokenDoLink && !jaConfirmouDoLink.current) {
      jaConfirmouDoLink.current = true;
      // Tira o token da barra de endereço e do histórico do navegador.
      setParametros({}, { replace: true });
      confirmar(tokenDoLink);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenDoLink]);

  function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    confirmar(token);
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Verificar e-mail</h1>
        {erro && <p className="erro">{erro}</p>}
        {ok ? (
          <>
            <p className="sucesso">E-mail confirmado — organização ativa.</p>
            <p>Antes de entrar, configure o MFA (obrigatório para Coordenação/Administração).</p>
            <Link className="link-simples" to="/mfa/configurar">Configurar MFA →</Link>
          </>
        ) : carregando ? (
          <p>Confirmando…</p>
        ) : (
          <>
            <p className="subtitulo">Abra o link enviado para o e-mail da conta administrativa, ou cole aqui o código do link.</p>
            <form onSubmit={enviar}>
              <label>
                Código de confirmação
                <input value={token} onChange={(e) => setToken(e.target.value)} required />
              </label>
              <button type="submit">Confirmar e-mail</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
