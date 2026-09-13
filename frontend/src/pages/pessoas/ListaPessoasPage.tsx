import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';
import type { Pessoa } from '../../lib/types';

const PODE_EDITAR = new Set(['coordenacao_administracao', 'equipe_tecnica']);

export function ListaPessoasPage() {
  const { identidade } = useAuth();
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    apiFetch<Pessoa[]>('/pessoas')
      .then(setPessoas)
      .catch((e) => setErro(e instanceof ApiError ? e.message : 'Erro ao carregar pessoas acolhidas'))
      .finally(() => setCarregando(false));
  }, []);

  const podeEditar = identidade ? PODE_EDITAR.has(identidade.papel) : false;

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>Pessoas acolhidas</h1>
        {podeEditar && <Link className="link-simples" to="/pessoas/nova">+ Nova pessoa</Link>}
      </div>
      <div className="cartao">
        {erro && <p className="erro">{erro}</p>}
        {carregando ? (
          <p>Carregando…</p>
        ) : pessoas.length === 0 ? (
          <p className="subtitulo">Nenhuma pessoa cadastrada ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Codinome</th>
                <th>Status</th>
                {podeEditar && <th></th>}
              </tr>
            </thead>
            <tbody>
              {pessoas.map((pessoa) => (
                <tr key={pessoa.id}>
                  <td>{pessoa.codinome}</td>
                  <td><span className={`selo ${pessoa.status}`}>{pessoa.status}</span></td>
                  {podeEditar && (
                    <td className="linha-acoes">
                      <Link className="link-simples" to={`/pessoas/${pessoa.id}`}>Editar</Link>
                      <Link className="link-simples" to={`/pessoas/${pessoa.id}/identificacao`}>Identificação</Link>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
