import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import { ROTULOS_TIPO_ATENDIMENTO, type Atendimento } from '../../lib/types';
import { formatarDataHora, hojeIso } from './datas';

export function AgendaPage() {
  const { identidade } = useAuth();
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');
  const [atendimentos, setAtendimentos] = useState<Atendimento[]>([]);
  const [incluirAnteriores, setIncluirAnteriores] = useState(false);
  const [incluirCancelados, setIncluirCancelados] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [cancelandoId, setCancelandoId] = useState<string | null>(null);

  async function carregar() {
    setCarregando(true);
    try {
      const filtro = incluirAnteriores ? '' : `?inicio=${encodeURIComponent(hojeIso())}`;
      setAtendimentos(await apiFetch<Atendimento[]>(`/atendimentos${filtro}`));
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao carregar a agenda');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incluirAnteriores]);

  async function cancelar(id: string) {
    setCancelandoId(id);
    setErro(null);
    try {
      await apiFetch(`/atendimentos/${id}/cancelar`, { method: 'POST' });
      await carregar();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao cancelar atendimento');
    } finally {
      setCancelandoId(null);
    }
  }

  const visiveis = incluirCancelados ? atendimentos : atendimentos.filter((a) => a.status === 'agendado');
  const vazio =
    identidade?.papel === 'equipe_tecnica'
      ? 'Nenhum atendimento agendado para as pessoas sob sua responsabilidade.'
      : 'Nenhum atendimento agendado.';

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>Agenda de atendimentos</h1>
        <Link className="link-simples" to="/agenda/novo">+ Agendar atendimento</Link>
      </div>
      <div className="cartao">
        <div className="linha-acoes" style={{ marginBottom: 12 }}>
          <label className="opcao">
            <input type="checkbox" checked={incluirAnteriores} onChange={(e) => setIncluirAnteriores(e.target.checked)} />
            Mostrar atendimentos anteriores
          </label>
          <label className="opcao">
            <input type="checkbox" checked={incluirCancelados} onChange={(e) => setIncluirCancelados(e.target.checked)} />
            Mostrar cancelados
          </label>
        </div>
        {erro && <p className="erro">{erro}</p>}
        {carregando ? (
          <p>Carregando…</p>
        ) : visiveis.length === 0 ? (
          <p className="subtitulo">{vazio}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Data e hora</th>
                <th>{singular}</th>
                <th>Tipo</th>
                <th>Profissional</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((atendimento) => (
                <tr key={atendimento.id}>
                  <td>{formatarDataHora(atendimento.data_hora)}</td>
                  <td>{atendimento.pessoa_codinome}</td>
                  <td>{ROTULOS_TIPO_ATENDIMENTO[atendimento.tipo]}</td>
                  <td>{atendimento.profissional_nome}</td>
                  <td><span className={`selo ${atendimento.status}`}>{atendimento.status}</span></td>
                  <td className="linha-acoes">
                    {atendimento.status === 'agendado' && (
                      <>
                        <Link className="link-simples" to={`/agenda/${atendimento.id}`}>Editar</Link>
                        <button
                          className="secundario"
                          onClick={() => cancelar(atendimento.id)}
                          disabled={cancelandoId === atendimento.id}
                        >
                          Cancelar
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
