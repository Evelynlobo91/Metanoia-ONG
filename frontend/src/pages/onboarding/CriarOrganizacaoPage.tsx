import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import type { TipoOrganizacao } from '../../lib/types';

/** Tela 1 do onboarding self-service (#40): cadastro público de uma nova organização. */
export function CriarOrganizacaoPage() {
  const [tipos, setTipos] = useState<TipoOrganizacao[]>([]);
  const [nome, setNome] = useState('');
  const [slug, setSlug] = useState('');
  const [tipoOrganizacaoId, setTipoOrganizacaoId] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [resultado, setResultado] = useState<{ organizacaoId: string; slug: string } | null>(null);

  useEffect(() => {
    apiFetch<TipoOrganizacao[]>('/tipos-organizacao', { auth: false })
      .then((lista) => {
        setTipos(lista);
        if (lista[0]) setTipoOrganizacaoId(lista[0].id);
      })
      .catch((e) => setErro(e instanceof ApiError ? e.message : 'Não foi possível carregar os tipos de organização'));
  }, []);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      const resposta = await apiFetch<{ organizacaoId: string; slug: string }>(
        '/organizacoes',
        { method: 'POST', auth: false, body: { nome, slug: slug || undefined, tipoOrganizacaoId, email, senha } },
      );
      setResultado(resposta);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao criar organização');
    } finally {
      setCarregando(false);
    }
  }

  if (resultado) {
    return (
      <div className="pagina">
        <div className="cartao">
          <h1>Organização criada</h1>
          <p className="sucesso">Falta confirmar o e-mail para ativar a conta.</p>
          <p>
            Enviamos um link de confirmação para <strong>{email}</strong>. Abra o e-mail e clique no link: ele vale por
            24 horas. Se não encontrar, confira a caixa de spam.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Cadastrar organização</h1>
        <p className="subtitulo">Cria a organização e a primeira conta administrativa.</p>
        {erro && <p className="erro">{erro}</p>}
        <form onSubmit={enviar}>
          <label>
            Nome da organização
            <input value={nome} onChange={(e) => setNome(e.target.value)} required />
          </label>
          <label>
            Slug (opcional — gerado a partir do nome se vazio)
            <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="minha-ong" />
          </label>
          <label>
            Tipo de organização
            <select value={tipoOrganizacaoId} onChange={(e) => setTipoOrganizacaoId(e.target.value)} required>
              {tipos.map((tipo) => (
                <option key={tipo.id} value={tipo.id}>{tipo.nome_exibicao}</option>
              ))}
            </select>
          </label>
          <label>
            E-mail da conta administrativa
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>
            Senha
            <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
          </label>
          <button type="submit" disabled={carregando || !tipoOrganizacaoId}>
            {carregando ? 'Criando…' : 'Criar organização'}
          </button>
        </form>
        <p className="subtitulo" style={{ marginTop: 16 }}>
          Já tem uma organização confirmada? <Link className="link-simples" to="/login">Entrar</Link>
        </p>
      </div>
    </div>
  );
}
