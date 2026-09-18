import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';

const CAMPOS: Array<{ chave: string; rotulo: string }> = [
  { chave: 'pessoa_atendida_singular', rotulo: 'Pessoa atendida (singular) — ex.: "Acolhida", "Animal resgatado"' },
  { chave: 'pessoa_atendida_plural', rotulo: 'Pessoas atendidas (plural)' },
  { chave: 'vaga_singular', rotulo: 'Vaga/leito (singular) — ex.: "Vaga/leito", "Baia/gaiola"' },
  { chave: 'vaga_plural', rotulo: 'Vagas/leitos (plural)' },
  { chave: 'equipe_interna', rotulo: 'Equipe interna — ex.: "Voluntárias", "Equipe"' },
];

/**
 * Edita o dicionário de termos da organização (#2/#39). Pré-preenchido com o
 * dicionário EFETIVO (GET /organizacoes/:id/termos: override quando existe,
 * senão o valor padrão do tipo da organização) — nunca um formulário em
 * branco, e a organização sempre revisa o que já está valendo antes de mudar
 * qualquer coisa.
 */
export function TermosPage() {
  const { identidade } = useAuth();
  const [valores, setValores] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    apiFetch<Record<string, string>>(`/organizacoes/${identidade!.organizacaoId}/termos`)
      .then(setValores)
      .catch((e) => setErro(e instanceof ApiError ? e.message : 'Erro ao carregar termos atuais'))
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setOk(false);
    setSalvando(true);
    try {
      await apiFetch(`/organizacoes/${identidade!.organizacaoId}/termos`, { method: 'PUT', body: { termos: valores } });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao salvar termos');
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) {
    return (
      <div className="pagina">
        <p>Carregando…</p>
      </div>
    );
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Terminologia da organização</h1>
        <p className="subtitulo">
          Esses rótulos aparecem em todo o sistema (menu, telas, relatórios) no lugar de "pessoa acolhida" ou "vaga" —
          ajuste para o vocabulário da sua organização. Os valores abaixo já refletem o que está em uso agora.
        </p>
        {erro && <p className="erro">{erro}</p>}
        {ok && <p className="sucesso">Termos salvos.</p>}
        <form onSubmit={enviar}>
          {CAMPOS.map(({ chave, rotulo }) => (
            <label key={chave}>
              {rotulo}
              <input
                value={valores[chave] ?? ''}
                onChange={(e) => setValores((atual) => ({ ...atual, [chave]: e.target.value }))}
                required
              />
            </label>
          ))}
          <button type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar termos'}</button>
        </form>
      </div>
    </div>
  );
}
