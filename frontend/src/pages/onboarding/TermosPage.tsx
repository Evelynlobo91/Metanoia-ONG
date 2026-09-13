import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';

/** Edição livre de termos institucionais (chave/valor) da própria organização — só Coordenação/Administração (ver migration 0007). */
export function TermosPage() {
  const { identidade } = useAuth();
  const [linhas, setLinhas] = useState<{ chave: string; valor: string }[]>([{ chave: '', valor: '' }]);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(false);

  function atualizarLinha(indice: number, campo: 'chave' | 'valor', valor: string) {
    setLinhas((atual) => atual.map((linha, i) => (i === indice ? { ...linha, [campo]: valor } : linha)));
  }

  function adicionarLinha() {
    setLinhas((atual) => [...atual, { chave: '', valor: '' }]);
  }

  function removerLinha(indice: number) {
    setLinhas((atual) => atual.filter((_, i) => i !== indice));
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setOk(false);
    setCarregando(true);
    try {
      const termos = Object.fromEntries(
        linhas.filter((linha) => linha.chave.trim().length > 0).map((linha) => [linha.chave.trim(), linha.valor]),
      );
      await apiFetch(`/organizacoes/${identidade!.organizacaoId}/termos`, { method: 'PUT', body: { termos } });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao salvar termos');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Termos da organização</h1>
        <p className="subtitulo">Chave/valor livres (ex.: termo-de-uso, política-de-privacidade).</p>
        {erro && <p className="erro">{erro}</p>}
        {ok && <p className="sucesso">Termos salvos.</p>}
        <form onSubmit={enviar}>
          {linhas.map((linha, indice) => (
            <div className="chave-valor" key={indice}>
              <input
                placeholder="chave_do_termo"
                value={linha.chave}
                onChange={(e) => atualizarLinha(indice, 'chave', e.target.value)}
              />
              <input
                placeholder="valor"
                value={linha.valor}
                onChange={(e) => atualizarLinha(indice, 'valor', e.target.value)}
              />
              <button type="button" className="secundario" onClick={() => removerLinha(indice)}>Remover</button>
            </div>
          ))}
          <button type="button" className="secundario" onClick={adicionarLinha}>+ Adicionar termo</button>
          <button type="submit" disabled={carregando}>{carregando ? 'Salvando…' : 'Salvar termos'}</button>
        </form>
      </div>
    </div>
  );
}
