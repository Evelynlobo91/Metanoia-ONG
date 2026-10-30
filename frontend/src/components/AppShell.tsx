import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { API_URL, apiFetch } from '../lib/api';
import { useMarcaDoSubdominio } from '../lib/subdominio';
import { useTermo } from '../lib/termos';
import { ROTULOS_PAPEL, type ConfiguracaoOrganizacao } from '../lib/types';

export function AppShell() {
  const { identidade, logout } = useAuth();
  const navigate = useNavigate();
  const [config, setConfig] = useState<ConfiguracaoOrganizacao | null>(null);
  const rotuloPessoas = useTermo('pessoa_atendida_plural', 'Pessoas acolhidas');
  const rotuloVagas = useTermo('vaga_plural', 'Vagas');
  const rotuloEquipe = useTermo('equipe_interna', 'Voluntárias e equipe');
  const marcaSubdominio = useMarcaDoSubdominio();
  // Antes do login, num subdomínio de ONG (#39/#40), o topo já mostra a marca dela.
  const marcaPublica = !identidade && marcaSubdominio.tipo === 'encontrada' ? marcaSubdominio.marca : null;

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
        {marcaPublica?.temLogo && (
          <img src={`${API_URL}/organizacoes/${marcaPublica.id}/logo`} alt={marcaPublica.nome} className="logo-organizacao" />
        )}
        <span className="marca">{config?.nome ?? marcaPublica?.nome ?? 'Metanoia'}</span>
        {identidade && (
          <nav className="nav">
            <NavLink to="/pessoas">{rotuloPessoas}</NavLink>
            <NavLink to="/vagas">{rotuloVagas}</NavLink>
            {(identidade.papel === 'coordenacao_administracao' || identidade.papel === 'equipe_tecnica') && (
              <NavLink to="/agenda">Agenda</NavLink>
            )}
            {(identidade.papel === 'coordenacao_administracao' || identidade.papel === 'financeiro_doacoes') && (
              <>
                <NavLink to="/financeiro/doacoes">Doações</NavLink>
                <NavLink to="/financeiro/despesas">Despesas</NavLink>
                <NavLink to="/financeiro/relatorio">Prestação de contas</NavLink>
              </>
            )}
            {identidade.papel === 'coordenacao_administracao' && (
              <>
                <NavLink to="/usuarios">{rotuloEquipe}</NavLink>
                <NavLink to="/configuracoes">Configurações institucionais</NavLink>
                <NavLink to="/auditoria">Auditoria</NavLink>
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
