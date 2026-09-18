import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import { ROTULOS_PAPEL, type Usuario } from '../../lib/types';

export function ListaUsuariosPage() {
  const tituloEquipe = useTermo('equipe_interna', 'Voluntárias e equipe');
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [desativandoId, setDesativandoId] = useState<string | null>(null);

  async function carregar() {
    setCarregando(true);
    try {
      setUsuarios(await apiFetch<Usuario[]>('/usuarios'));
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao carregar contas');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  async function desativar(id: string) {
    setDesativandoId(id);
    setErro(null);
    try {
      await apiFetch(`/usuarios/${id}/desativar`, { method: 'POST' });
      await carregar();
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao desativar conta');
    } finally {
      setDesativandoId(null);
    }
  }

  return (
    <div className="pagina larga">
      <div className="cabecalho-pagina">
        <h1>{tituloEquipe}</h1>
        <Link className="link-simples" to="/usuarios/nova">+ Nova conta</Link>
      </div>
      <div className="cartao">
        {erro && <p className="erro">{erro}</p>}
        {carregando ? (
          <p>Carregando…</p>
        ) : usuarios.length === 0 ? (
          <p className="subtitulo">Nenhuma conta cadastrada ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Perfil de acesso</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {usuarios.map((usuario) => (
                <tr key={usuario.id}>
                  <td>{usuario.nome}</td>
                  <td>{usuario.email}</td>
                  <td>{ROTULOS_PAPEL[usuario.papel]}</td>
                  <td><span className={`selo ${usuario.status}`}>{usuario.status}</span></td>
                  <td className="linha-acoes">
                    <Link className="link-simples" to={`/usuarios/${usuario.id}`}>Editar</Link>
                    {usuario.status === 'ativo' && (
                      <button
                        className="secundario"
                        onClick={() => desativar(usuario.id)}
                        disabled={desativandoId === usuario.id}
                      >
                        Desativar
                      </button>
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
