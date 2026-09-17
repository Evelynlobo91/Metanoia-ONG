import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ROTULOS_PAPEL } from '../lib/types';

export function AppShell() {
  const { identidade, logout } = useAuth();
  const navigate = useNavigate();

  async function sair() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="shell">
      <header className="topo">
        <span className="marca">Metanoia</span>
        {identidade && (
          <nav className="nav">
            <NavLink to="/pessoas">Pessoas acolhidas</NavLink>
            <NavLink to="/vagas">Vagas</NavLink>
            {identidade.papel === 'coordenacao_administracao' && (
              <>
                <NavLink to="/usuarios">Voluntárias e equipe</NavLink>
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
