import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { API_URL, apiFetch, ApiError } from '../../lib/api';
import type { ConfiguracaoOrganizacao } from '../../lib/types';

function ImagemInstitucional({
  titulo,
  descricao,
  disponivel,
  urlAtual,
  onEnviar,
  onRemover,
}: {
  titulo: string;
  descricao: string;
  disponivel: boolean;
  urlAtual: string;
  onEnviar: (arquivo: File) => Promise<void>;
  onRemover: () => Promise<void>;
}) {
  const [arquivoSelecionado, setArquivoSelecionado] = useState<File | null>(null);
  const [previaUrl, setPreviaUrl] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function selecionar(arquivo: File | undefined) {
    setErro(null);
    if (previaUrl) URL.revokeObjectURL(previaUrl);
    if (!arquivo) {
      setArquivoSelecionado(null);
      setPreviaUrl(null);
      return;
    }
    setArquivoSelecionado(arquivo);
    setPreviaUrl(URL.createObjectURL(arquivo));
  }

  async function enviar() {
    if (!arquivoSelecionado) return;
    setEnviando(true);
    setErro(null);
    try {
      await onEnviar(arquivoSelecionado);
      selecionar(undefined);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao enviar imagem');
    } finally {
      setEnviando(false);
    }
  }

  async function remover() {
    setEnviando(true);
    setErro(null);
    try {
      await onRemover();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao remover imagem');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="cartao" style={{ marginTop: 16 }}>
      <h2>{titulo}</h2>
      <p className="subtitulo">{descricao}</p>
      {erro && <p className="erro">{erro}</p>}
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div>
          <p className="subtitulo">{previaUrl ? 'Pré-visualização' : 'Atual'}</p>
          {previaUrl ? (
            <img src={previaUrl} alt={`Pré-visualização de ${titulo}`} style={{ maxWidth: 200, maxHeight: 120 }} />
          ) : disponivel ? (
            <img src={urlAtual} alt={titulo} style={{ maxWidth: 200, maxHeight: 120 }} />
          ) : (
            <p className="subtitulo">Nenhuma imagem enviada ainda.</p>
          )}
        </div>
      </div>
      <div className="rodape-form" style={{ marginTop: 12 }}>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => selecionar(e.target.files?.[0])} />
        <button onClick={enviar} disabled={!arquivoSelecionado || enviando}>
          {enviando ? 'Enviando…' : 'Enviar'}
        </button>
        {disponivel && (
          <button className="secundario" onClick={remover} disabled={enviando}>
            Remover
          </button>
        )}
      </div>
    </div>
  );
}

export function ConfiguracoesPage() {
  const { identidade } = useAuth();
  const [config, setConfig] = useState<ConfiguracaoOrganizacao | null>(null);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const organizacaoId = identidade?.organizacaoId ?? '';

  async function carregar() {
    setCarregando(true);
    try {
      const dados = await apiFetch<ConfiguracaoOrganizacao>(`/organizacoes/${organizacaoId}`);
      setConfig(dados);
      setNome(dados.nome);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao carregar configurações');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    if (organizacaoId) carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizacaoId]);

  async function salvarNome(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setOk(false);
    setSalvando(true);
    try {
      await apiFetch(`/organizacoes/${organizacaoId}`, { method: 'PATCH', body: { nome } });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao salvar nome');
    } finally {
      setSalvando(false);
    }
  }

  async function enviarImagem(campo: 'logo' | 'capa', arquivo: File) {
    const formData = new FormData();
    formData.append('arquivo', arquivo);
    await apiFetch(`/organizacoes/${organizacaoId}/${campo}`, { method: 'POST', body: formData });
    await carregar();
  }

  async function removerImagem(campo: 'logo' | 'capa') {
    await apiFetch(`/organizacoes/${organizacaoId}/${campo}`, { method: 'DELETE' });
    await carregar();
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
        <h1>Configurações institucionais</h1>
        <p className="subtitulo">Nome, logo e imagem de capa da organização — aplicados em todo o sistema.</p>
        {erro && <p className="erro">{erro}</p>}
        {ok && <p className="sucesso">Salvo.</p>}
        <form onSubmit={salvarNome}>
          <label>
            Nome da organização
            <input value={nome} onChange={(e) => setNome(e.target.value)} required />
          </label>
          <button type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar nome'}</button>
        </form>
      </div>

      {config && (
        <>
          <ImagemInstitucional
            titulo="Logo"
            descricao="Aparece no cabeçalho do sistema. PNG, JPEG ou WebP, até 2MB."
            disponivel={config.logoDisponivel}
            urlAtual={`${API_URL}/organizacoes/${organizacaoId}/logo`}
            onEnviar={(arquivo) => enviarImagem('logo', arquivo)}
            onRemover={() => removerImagem('logo')}
          />
          <ImagemInstitucional
            titulo="Imagem de capa"
            descricao="Banner institucional. PNG, JPEG ou WebP, até 5MB. Evite fotos que identifiquem rosto ou endereço de pessoas atendidas."
            disponivel={config.capaDisponivel}
            urlAtual={`${API_URL}/organizacoes/${organizacaoId}/capa`}
            onEnviar={(arquivo) => enviarImagem('capa', arquivo)}
            onRemover={() => removerImagem('capa')}
          />
        </>
      )}
    </div>
  );
}
