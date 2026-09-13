import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function HomePage() {
  const { identidade } = useAuth();

  if (identidade) {
    return (
      <div className="pagina">
        <div className="cartao">
          <h1>Metanoia</h1>
          <p className="subtitulo">Escolha uma área no menu acima.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Metanoia</h1>
        <p className="subtitulo">Gestão de acolhimento, vagas e voluntariado.</p>
        <div className="rodape-form">
          <Link to="/login"><button>Entrar</button></Link>
          <Link to="/onboarding/nova-organizacao"><button className="secundario">Cadastrar organização</button></Link>
        </div>
      </div>
    </div>
  );
}
