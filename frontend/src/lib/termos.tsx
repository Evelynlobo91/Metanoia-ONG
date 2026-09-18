import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { apiFetch } from './api';

type Termos = Record<string, string>;

const TermosContext = createContext<Termos>({});

/**
 * Dicionário de termos (#2/#39) — cada organização escolhe seus próprios
 * rótulos (ex.: "Acolhida" vs. "Animal resgatado" vs. "Beneficiário" para a
 * mesma chave `pessoa_atendida_singular`). Carregado uma vez por sessão,
 * igual à configuração institucional (nome/logo) em AppShell.
 */
export function TermosProvider({ children }: { children: ReactNode }) {
  const { identidade } = useAuth();
  const [termos, setTermos] = useState<Termos>({});

  useEffect(() => {
    if (!identidade?.organizacaoId) {
      setTermos({});
      return;
    }
    apiFetch<Termos>(`/organizacoes/${identidade.organizacaoId}/termos`)
      .then(setTermos)
      .catch(() => setTermos({}));
  }, [identidade?.organizacaoId]);

  return <TermosContext.Provider value={termos}>{children}</TermosContext.Provider>;
}

/**
 * `useTermo('pessoa_atendida_plural', 'Pessoas acolhidas')` — o fallback é o
 * que aparece para platform_admin (sem organização), antes do carregamento,
 * ou se a chave não existir no dicionário efetivo (#39: "fallback visual e de
 * terminologia... caso a organização ainda não tenha concluído a
 * configuração").
 */
export function useTermo(chave: string, fallback: string): string {
  const termos = useContext(TermosContext);
  return termos[chave] ?? fallback;
}
