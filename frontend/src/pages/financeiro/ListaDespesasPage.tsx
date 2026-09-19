import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import type { Despesa } from '../../lib/types';

const ROTULOS_CATEGORIA: Record<string, string> = { fixa: 'Fixa', variavel: 'Variável' };

export function ListaDespesasPage() {
  const [despesas, setDespesas] = useState<Despesa[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [removendoId, setRemovendoId] = useState<string | null>(null);

  async function carregar() {
    setCarregando(true);
    try {
      setDespesas(await apiFetch<Despesa[]>('/financeiro/despesas'));
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao carregar despesas');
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
      await apiFetch(`/financeiro/despesas/${id}`, { method: 'DELETE' });
      await carregar();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao remover despesa');
    } finally {
      setRemovendoId(null);
    }
  }

  const total = despesas.reduce((soma, d) => soma + Number(d.valor), 0);

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>Despesas</h1>
        <Link className="link-simples" to="/financeiro/despesas/nova">+ Registrar despesa</Link>
      </div>
      <div className="cartao">
        {erro && <p className="erro">{erro}</p>}
        {carregando ? (
          <p>Carregando…</p>
        ) : despesas.length === 0 ? (
          <p className="subtitulo">Nenhuma despesa registrada ainda.</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Categoria</th>
                  <th>Descrição</th>
                  <th>Valor</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {despesas.map((despesa) => (
                  <tr key={despesa.id}>
                    <td>{despesa.data_despesa}</td>
                    <td>{ROTULOS_CATEGORIA[despesa.categoria]}</td>
                    <td>{despesa.descricao}</td>
                    <td>R$ {Number(despesa.valor).toFixed(2)}</td>
                    <td className="linha-acoes">
                      <button className="secundario" onClick={() => remover(despesa.id)} disabled={removendoId === despesa.id}>
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="subtitulo" style={{ marginTop: 12 }}>Total: R$ {total.toFixed(2)}</p>
          </>
        )}
      </div>
    </div>
  );
}
