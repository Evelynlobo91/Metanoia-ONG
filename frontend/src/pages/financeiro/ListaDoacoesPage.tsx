import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { ROTULOS_TIPO_DOACAO, type Doacao } from '../../lib/types';

export function ListaDoacoesPage() {
  const [doacoes, setDoacoes] = useState<Doacao[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [removendoId, setRemovendoId] = useState<string | null>(null);

  async function carregar() {
    setCarregando(true);
    try {
      setDoacoes(await apiFetch<Doacao[]>('/financeiro/doacoes'));
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao carregar doações');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  async function remover(id: string) {
    setRemovendoId(id);
    setErro(null);
    try {
      await apiFetch(`/financeiro/doacoes/${id}`, { method: 'DELETE' });
      await carregar();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao remover doação');
    } finally {
      setRemovendoId(null);
    }
  }

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>Doações</h1>
        <Link className="link-simples" to="/financeiro/doacoes/nova">+ Registrar doação</Link>
      </div>
      <div className="cartao">
        {erro && <p className="erro">{erro}</p>}
        {carregando ? (
          <p>Carregando…</p>
        ) : doacoes.length === 0 ? (
          <p className="subtitulo">Nenhuma doação registrada ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Tipo</th>
                <th>Valor/Descrição</th>
                <th>Doador</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {doacoes.map((doacao) => (
                <tr key={doacao.id}>
                  <td>{doacao.data_doacao}</td>
                  <td>{ROTULOS_TIPO_DOACAO[doacao.tipo]}</td>
                  <td>{doacao.tipo === 'dinheiro' ? `R$ ${Number(doacao.valor).toFixed(2)}` : doacao.descricao}</td>
                  <td>{doacao.doador_nome ?? '—'}</td>
                  <td className="linha-acoes">
                    <button className="secundario" onClick={() => remover(doacao.id)} disabled={removendoId === doacao.id}>
                      Remover
                    </button>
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
