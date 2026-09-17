import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { API_URL, apiFetch } from '../lib/api';
import { ROTULOS_PAPEL, type ConfiguracaoOrganizacao } from '../lib/types';

export function AppShell() {
  const { identidade, logout } = useAuth();
  const navigate = useNavigate();
  const [config, setConfig] = useState<ConfiguracaoOrganizacao | null>(null);

  // platform_admin não tem organizacao_id — nunca tenta carregar marca de
  // organização nenhuma (ver ADR 0001: sem acesso de rotina a dado
  // operacional). Falha ao carregar (ex.: organização ainda pendente) é
  // tratada em silêncio — o fallback abaixo (wordmark "Metanoia") já cobre
  // o caso de #39 ("organização ainda não concluiu a configuração").
  useEffect(() => {
    if (!identidade?.organizacaoId) {
      setConfig(null);
      return;
    }
    apiFetch<ConfiguracaoOrganizacao>(`/organizacoes/${identidade.organizacaoId}`)
      .then(setConfig)
      .catch(() => setConfig(null));
  }, [identidade?.organizacaoId]);

  async function sair() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="shell">
      <header className="topo">
        {config?.logoDisponivel && (
          <img
            src={`${API_URL}/organizacoes/${identidade!.organizacaoId}/logo`}
            alt={config.nome}
            className="logo-organizacao"
          />
        )}
        <span className="marca">{config?.nome ?? 'Metanoia'}</span>
        {identidade && (
          <nav className="nav">
            <NavLink to="/pessoas">Pessoas acolhidas</NavLink>
            <NavLink to="/vagas">Vagas</NavLink>
            {identidade.papel === 'coordenacao_administracao' && (
              <>
                <NavLink to="/usuarios">Voluntárias e equipe</NavLink>
                <NavLink to="/configuracoes">Configurações institucionais</NavLink>
                <NavLink to="/onboarding/termos">Termos da organização</NavLink>
                <NavLink to="/onboarding/concluir">Concluir onboarding</NavLink>
              </>
            )}
          </nav>
        )}
        {identidade && (
          <div className="usuario">
            <span>{ROTULOS_PAPEL[identidade.papel]}</span>
            <button onClick={sair}>Sair</button>
          </div>
        )}
      </header>
      <main className="conteudo">
        <Outlet />
      </main>
    </div>
  );
}
