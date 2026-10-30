import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, EVENTO_SESSAO_EXPIRADA } from '../lib/api';
import { identidadeAtual, limparSessao, salvarSessao, type Identidade } from '../lib/session';
import { slugDoSubdominio } from '../lib/subdominio';

interface ParDeTokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthContextValor {
  identidade: Identidade | null;
  login: (email: string, senha: string, codigoMfa?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValor | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [identidade, setIdentidade] = useState<Identidade | null>(() => identidadeAtual());
  const navigate = useNavigate();

  // Dispara quando qualquer chamada autenticada volta 401 mesmo depois de
  // tentar renovar o refresh token (ver lib/api.ts) — centraliza o logout e
  // redirecionamento em vez de cada tela tratar isso por conta própria.
  useEffect(() => {
    function aoExpirar() {
      limparSessao();
      setIdentidade(null);
      navigate('/login', { state: { motivo: 'sessao-expirada' } });
    }
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, aoExpirar);
    return () => window.removeEventListener(EVENTO_SESSAO_EXPIRADA, aoExpirar);
  }, [navigate]);

  async function login(email: string, senha: string, codigoMfa?: string): Promise<void> {
    const par = await apiFetch<ParDeTokens>('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email, senha, codigoMfa: codigoMfa || undefined, organizacaoSlug: slugDoSubdominio() ?? undefined },
    });
    salvarSessao(par);
    setIdentidade(identidadeAtual());
  }

  async function logout(): Promise<void> {
    const sessao = localStorage.getItem('metanoia_sessao');
    if (sessao) {
      try {
        const { refreshToken } = JSON.parse(sessao);
        await apiFetch('/auth/logout', { method: 'POST', auth: false, body: { refreshToken } });
      } catch {
        /* logout é best-effort no cliente */
      }
    }
    limparSessao();
    setIdentidade(null);
  }

  const valor = useMemo(() => ({ identidade, login, logout }), [identidade]);

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValor {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  return contexto;
}
