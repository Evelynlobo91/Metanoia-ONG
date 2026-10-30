import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import { ROTULOS_ACAO_AUDITORIA, ROTULOS_PAPEL, type AcaoAuditoria, type EntradaAuditoria } from '../../lib/types';

const POR_PAGINA = 50;

/** Nome de tabela → texto para quem usa o sistema. Recurso desconhecido aparece cru: melhor do que esconder uma entrada. */
function useRotulosRecurso(): Record<string, string> {
  const pessoa = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');
  const vaga = useTermo('vaga_singular', 'Vaga');
  return {
    pessoa_atendida: `Ficha (${pessoa.toLowerCase()})`,
    pessoa_atendida_identificacao: 'Dados de identificação',
    atendimento: 'Atendimento',
    vaga,
    usuario: 'Conta de usuária',
    organizacao: 'Organização',
    organizacao_termo: 'Termos da organização',
    doacao: 'Doação',
    despesa: 'Despesa',
  };
}

function descrever(entrada: EntradaAuditoria): string {
  if (entrada.campos?.length) return `Campos: ${entrada.campos.join(', ')}`;
  if (entrada.detalhes && typeof entrada.detalhes.quantidade === 'number') return `${entrada.detalhes.quantidade} registro(s)`;
  return '';
}

export function AuditoriaPage() {
  const [parametros] = useSearchParams();
  const recursoId = parametros.get('recursoId');
  const rotulosRecurso = useRotulosRecurso();
  const [acao, setAcao] = useState<AcaoAuditoria | ''>('');
  const [recurso, setRecurso] = useState('');
  const [entradas, setEntradas] = useState<EntradaAuditoria[]>([]);
  const [haMais, setHaMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  async function carregar(antesDe?: string) {
    setCarregando(true);
    setErro(null);
    const query = new URLSearchParams({ limite: String(POR_PAGINA) });
    if (acao) query.set('acao', acao);
    if (recurso) query.set('recurso', recurso);
    if (recursoId) query.set('recursoId', recursoId);
    if (antesDe) query.set('antesDe', antesDe);
    try {
      const pagina = await apiFetch<EntradaAuditoria[]>(`/auditoria?${query}`);
      setEntradas((atuais) => (antesDe ? [...atuais, ...pagina] : pagina));
      setHaMais(pagina.length === POR_PAGINA);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao carregar a auditoria');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acao, recurso, recursoId]);

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>{recursoId ? 'Histórico de acesso deste registro' : 'Auditoria'}</h1>
      </div>
      <div className="cartao">
        <p className="subtitulo">
          Quem leu ou alterou dados sensíveis, e quando. O registro guarda só os nomes dos campos, nunca os valores, e
          ninguém consegue editá-lo ou apagá-lo.
        </p>
        <div className="linha-acoes" style={{ margin: '12px 0' }}>
          <label>
            Ação
            <select value={acao} onChange={(e) => setAcao(e.target.value as AcaoAuditoria | '')}>
              <option value="">Todas</option>
              {(Object.keys(ROTULOS_ACAO_AUDITORIA) as AcaoAuditoria[]).map((a) => (
                <option key={a} value={a}>{ROTULOS_ACAO_AUDITORIA[a]}</option>
              ))}
            </select>
          </label>
          {!recursoId && (
            <label>
              Tipo de registro
              <select value={recurso} onChange={(e) => setRecurso(e.target.value)}>
                <option value="">Todos</option>
                {Object.entries(rotulosRecurso).map(([chave, rotulo]) => (
                  <option key={chave} value={chave}>{rotulo}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {erro && <p className="erro">{erro}</p>}
        {!carregando && entradas.length === 0 ? (
          <p className="subtitulo">Nenhuma entrada encontrada.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Quem</th>
                <th>Ação</th>
                <th>Registro</th>
                <th>Detalhe</th>
              </tr>
            </thead>
            <tbody>
              {entradas.map((entrada) => (
                <tr key={entrada.id}>
                  <td>{new Date(entrada.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })}</td>
                  <td>
                    {entrada.usuario_nome ?? (entrada.usuario_id ? 'Conta removida' : 'Sistema')}
                    {entrada.papel && <div className="subtitulo">{ROTULOS_PAPEL[entrada.papel] ?? entrada.papel}</div>}
                  </td>
                  <td>{ROTULOS_ACAO_AUDITORIA[entrada.acao]}</td>
                  <td>{rotulosRecurso[entrada.recurso] ?? entrada.recurso}</td>
                  <td>{descrever(entrada)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {carregando && <p>Carregando…</p>}
        {haMais && !carregando && (
          <button className="secundario" style={{ marginTop: 12 }} onClick={() => carregar(entradas[entradas.length - 1].id)}>
            Carregar mais
          </button>
        )}
      </div>
    </div>
  );
}
