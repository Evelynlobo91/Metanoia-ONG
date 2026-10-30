import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import type { Pessoa, Usuario } from '../../lib/types';

export function EditarPessoaPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { identidade } = useAuth();
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');
  const [codinome, setCodinome] = useState('');
  const [status, setStatus] = useState<'ativo' | 'desligado' | ''>('');
  const [responsavelId, setResponsavelId] = useState('');
  const [responsavelAtual, setResponsavelAtual] = useState<string | null>(null);
  const [equipeTecnica, setEquipeTecnica] = useState<Usuario[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(false);

  // Só a coordenação distribui casos (#16) — o backend recusa responsavelId
  // vindo de qualquer outro perfil, então o campo nem aparece para eles.
  const defineResponsavel = identidade?.papel === 'coordenacao_administracao';

  useEffect(() => {
    if (!defineResponsavel) return;
    Promise.all([apiFetch<Pessoa[]>('/pessoas'), apiFetch<Usuario[]>('/usuarios')])
      .then(([pessoas, usuarios]) => {
        const atual = pessoas.find((p) => p.id === id)?.responsavel_id ?? null;
        setResponsavelAtual(atual);
        setResponsavelId(atual ?? '');
        setEquipeTecnica(usuarios.filter((u) => u.papel === 'equipe_tecnica' && u.status === 'ativo'));
      })
      .catch((e) => setErro(e instanceof ApiError ? e.message : 'Erro ao carregar a equipe técnica'));
  }, [defineResponsavel, id]);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setOk(false);
    setCarregando(true);
    try {
      await apiFetch(`/pessoas/${id}`, {
        method: 'PATCH',
        body: {
          codinome: codinome || undefined,
          status: status || undefined,
          responsavelId: defineResponsavel && responsavelId && responsavelId !== responsavelAtual ? responsavelId : undefined,
        },
      });
      setResponsavelAtual(responsavelId || null);
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao atualizar pessoa');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Editar {singular}</h1>
        {erro && <p className="erro">{erro}</p>}
        {ok && <p className="sucesso">Atualizado.</p>}
        <form onSubmit={enviar}>
          <label>
            Novo codinome (deixe vazio para manter)
            <input value={codinome} onChange={(e) => setCodinome(e.target.value)} />
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as any)}>
              <option value="">— manter —</option>
              <option value="ativo">Ativo</option>
              <option value="desligado">Desligado</option>
            </select>
          </label>
          {defineResponsavel && (
            <label>
              Responsável na equipe técnica (vê e agenda os atendimentos desta ficha)
              <select value={responsavelId} onChange={(e) => setResponsavelId(e.target.value)}>
                <option value="" disabled={responsavelAtual !== null}>— sem responsável —</option>
                {equipeTecnica.map((membro) => (
                  <option key={membro.id} value={membro.id}>{membro.nome}</option>
                ))}
              </select>
            </label>
          )}
          <div className="rodape-form">
            <button type="submit" disabled={carregando}>{carregando ? 'Salvando…' : 'Salvar'}</button>
            <button type="button" className="secundario" onClick={() => navigate('/pessoas')}>Voltar</button>
          </div>
        </form>
        <p className="subtitulo" style={{ marginTop: 16 }}>
          <Link className="link-simples" to={`/pessoas/${id}/identificacao`}>Ver/editar dados de identificação →</Link>
        </p>
        {defineResponsavel && (
          <p className="subtitulo">
            <Link className="link-simples" to={`/auditoria?recursoId=${id}`}>Quem acessou ou alterou esta ficha →</Link>
          </p>
        )}
      </div>
    </div>
  );
}
