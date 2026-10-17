import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import type { Pessoa } from '../../lib/types';

const PODE_EDITAR = new Set(['coordenacao_administracao', 'equipe_tecnica']);

export function ListaPessoasPage() {
  const { identidade } = useAuth();
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const plural = useTermo('pessoa_atendida_plural', 'Pessoas acolhidas');
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');

  useEffect(() => {
    apiFetch<Pessoa[]>('/pessoas')
      .then(setPessoas)
      .catch((e) => setErro(e instanceof ApiError ? e.message : `Erro ao carregar ${plural.toLowerCase()}`))
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const podeEditar = identidade ? PODE_EDITAR.has(identidade.papel) : false;
  // Voluntária não recebe responsavel_* do backend (#16) — mesma regra aqui.
  const mostraResponsavel = podeEditar;

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>{plural}</h1>
        {podeEditar && <Link className="link-simples" to="/pessoas/nova">+ Cadastrar {singular}</Link>}
      </div>
      <div className="cartao">
        {erro && <p className="erro">{erro}</p>}
        {carregando ? (
          <p>Carregando…</p>
        ) : pessoas.length === 0 ? (
          <p className="subtitulo">Nenhum registro cadastrado ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Codinome</th>
                <th>Status</th>
                {mostraResponsavel && <th>Responsável</th>}
                {podeEditar && <th></th>}
              </tr>
            </thead>
            <tbody>
              {pessoas.map((pessoa) => (
                <tr key={pessoa.id}>
                  <td>{pessoa.codinome}</td>
                  <td><span className={`selo ${pessoa.status}`}>{pessoa.status}</span></td>
                  {mostraResponsavel && <td>{pessoa.responsavel_nome ?? '—'}</td>}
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
