import { useState } from 'react';
import { ApiError, baixarArquivo } from '../../lib/api';

function salvarBlob(blob: Blob, nomeArquivo: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  link.click();
  URL.revokeObjectURL(url);
}

export function RelatorioPage() {
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<'csv' | 'pdf' | null>(null);

  function query(): string {
    const parametros = new URLSearchParams();
    if (inicio) parametros.set('inicio', inicio);
    if (fim) parametros.set('fim', fim);
    const texto = parametros.toString();
    return texto ? `?${texto}` : '';
  }

  async function baixar(formato: 'csv' | 'pdf') {
    setErro(null);
    setBaixando(formato);
    try {
      const { blob, nomeArquivo } = await baixarArquivo(`/financeiro/relatorio/${formato}${query()}`);
      salvarBlob(blob, nomeArquivo ?? `prestacao-de-contas.${formato}`);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao gerar relatório');
    } finally {
      setBaixando(null);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Prestação de contas</h1>
        <p className="subtitulo">Exporta doações e despesas do período selecionado (deixe vazio para incluir tudo).</p>
        {erro && <p className="erro">{erro}</p>}
        <label>
          De
          <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </label>
        <label>
          Até
          <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
        </label>
        <div className="rodape-form">
          <button onClick={() => baixar('csv')} disabled={baixando !== null}>
            {baixando === 'csv' ? 'Gerando…' : 'Baixar CSV'}
          </button>
          <button className="secundario" onClick={() => baixar('pdf')} disabled={baixando !== null}>
            {baixando === 'pdf' ? 'Gerando…' : 'Baixar PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
