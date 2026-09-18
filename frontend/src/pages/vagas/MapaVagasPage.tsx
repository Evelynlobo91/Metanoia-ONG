import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import type { Pessoa, Vaga } from '../../lib/types';

const PODE_GERENCIAR = new Set(['coordenacao_administracao', 'equipe_tecnica']);

export function MapaVagasPage() {
  const { identidade } = useAuth();
  const plural = useTermo('vaga_plural', 'Vagas');
  const singular = useTermo('vaga_singular', 'Vaga');
  const [vagas, setVagas] = useState<Vaga[]>([]);
  const [pessoasDisponiveis, setPessoasDisponiveis] = useState<Pessoa[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupandoId, setOcupandoId] = useState<string | null>(null);
  const [selecaoPessoa, setSelecaoPessoa] = useState<Record<string, string>>({});

  const podeGerenciar = identidade ? PODE_GERENCIAR.has(identidade.papel) : false;

  async function carregar() {
    setCarregando(true);
    try {
      const listaVagas = await apiFetch<Vaga[]>('/vagas');
      setVagas(listaVagas);
      if (podeGerenciar) {
        const pessoas = await apiFetch<Pessoa[]>('/pessoas');
        setPessoasDisponiveis(pessoas.filter((p) => p.status === 'ativo'));
      }
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao carregar vagas');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ocupar(vagaId: string) {
    const pessoaId = selecaoPessoa[vagaId];
    if (!pessoaId) return;
    setOcupandoId(vagaId);
    setErro(null);
    try {
      await apiFetch(`/vagas/${vagaId}/ocupar`, { method: 'POST', body: { pessoaId } });
      await carregar();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao ocupar vaga');
    } finally {
      setOcupandoId(null);
    }
  }

  async function liberar(vagaId: string) {
    setOcupandoId(vagaId);
    setErro(null);
    try {
      await apiFetch(`/vagas/${vagaId}/liberar`, { method: 'POST' });
      await carregar();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao liberar vaga');
    } finally {
      setOcupandoId(null);
    }
  }

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>Mapa de {plural.toLowerCase()}</h1>
        {podeGerenciar && <Link className="link-simples" to="/vagas/nova">+ Cadastrar {singular.toLowerCase()}</Link>}
      </div>
      <div className="cartao">
        {erro && <p className="erro">{erro}</p>}
        {carregando ? (
          <p>Carregando…</p>
        ) : vagas.length === 0 ? (
          <p className="subtitulo">Nenhuma vaga cadastrada ainda.</p>
        ) : (
          <div className="grade-vagas">
            {vagas.map((vaga) => (
              <div key={vaga.id} className="cartao" style={{ margin: 0 }}>
                <strong>{vaga.identificador}</strong>
                <p><span className={`selo ${vaga.status}`}>{vaga.status}</span></p>
                {vaga.ocupante && <p className="subtitulo">Ocupada por {vaga.ocupante.codinome}</p>}
                {podeGerenciar && vaga.status === 'disponivel' && (
                  <div className="rodape-form">
                    <select
                      value={selecaoPessoa[vaga.id] ?? ''}
                      onChange={(e) => setSelecaoPessoa((atual) => ({ ...atual, [vaga.id]: e.target.value }))}
                    >
                      <option value="">Selecione a pessoa</option>
                      {pessoasDisponiveis.map((pessoa) => (
                        <option key={pessoa.id} value={pessoa.id}>{pessoa.codinome}</option>
                      ))}
                    </select>
                    <button
                      onClick={() => ocupar(vaga.id)}
                      disabled={!selecaoPessoa[vaga.id] || ocupandoId === vaga.id}
                    >
                      Ocupar
                    </button>
                  </div>
                )}
                {podeGerenciar && vaga.status === 'ocupada' && (
                  <button className="secundario" onClick={() => liberar(vaga.id)} disabled={ocupandoId === vaga.id}>
                    Liberar
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
