import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { ApiError } from '../../lib/api';
import { useMarcaDoSubdominio } from '../../lib/subdominio';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const sessaoExpirada = (location.state as { motivo?: string } | null)?.motivo === 'sessao-expirada';
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [codigoMfa, setCodigoMfa] = useState('');
  const [pedirMfa, setPedirMfa] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const marca = useMarcaDoSubdominio();

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await login(email, senha, codigoMfa || undefined);
      navigate('/pessoas');
    } catch (e) {
      if (e instanceof ApiError) {
        setErro(e.message);
        if (e.message.toLowerCase().includes('mfa')) setPedirMfa(true);
      } else {
        setErro('Erro inesperado ao entrar');
      }
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>{marca.tipo === 'encontrada' ? `Entrar em ${marca.marca.nome}` : 'Entrar'}</h1>
        {marca.tipo === 'nao-encontrada' && (
          <p className="erro">
            Não encontramos uma organização ativa neste endereço. Confira o endereço ou entre pelo site principal.
          </p>
        )}
        {sessaoExpirada && !erro && <p className="erro">Sua sessão expirou — entre novamente.</p>}
        {erro && (
          <p className="erro">
            {erro}
            {erro.toLowerCase().includes('iniciar-configuracao') && (
              <>
                {' '}
                <Link className="link-simples" to="/mfa/configurar">Configurar MFA →</Link>
              </>
            )}
          </p>
        )}
        <form onSubmit={enviar}>
          <label>
            E-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            Senha
            <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
          </label>
          {pedirMfa && (
            <label>
              Código MFA
              <input value={codigoMfa} onChange={(e) => setCodigoMfa(e.target.value)} inputMode="numeric" />
            </label>
          )}
          <button type="submit" disabled={carregando}>{carregando ? 'Entrando…' : 'Entrar'}</button>
        </form>
        <p className="subtitulo" style={{ marginTop: 16 }}>
          Ainda não tem conta? <Link className="link-simples" to="/onboarding/nova-organizacao">Cadastrar organização</Link>
        </p>
      </div>
    </div>
  );
}
