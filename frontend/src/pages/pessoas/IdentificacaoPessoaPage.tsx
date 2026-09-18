import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import { useTermo } from '../../lib/termos';
import type { Identificacao } from '../../lib/types';

/** Dados sensíveis (cifrados em repouso no banco, ver pgcrypto.util) — só Coordenação/Equipe técnica, conforme roles.guard + RLS. */
export function IdentificacaoPessoaPage() {
  const { id } = useParams<{ id: string }>();
  const singular = useTermo('pessoa_atendida_singular', 'Pessoa acolhida');
  const [nomeReal, setNomeReal] = useState('');
  const [cpf, setCpf] = useState('');
  const [endereco, setEndereco] = useState('');
  const [telefone, setTelefone] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [existente, setExistente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    apiFetch<Identificacao>(`/pessoas/${id}/identificacao`)
      .then((dados) => {
        setNomeReal(dados.nome_real ?? '');
        setCpf(dados.cpf ?? '');
        setEndereco(dados.endereco ?? '');
        setTelefone(dados.telefone ?? '');
        setDataNascimento(dados.data_nascimento ?? '');
        setExistente(true);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) return; // ainda não cadastrada — formulário vazio é o estado normal
        setErro(e instanceof ApiError ? e.message : 'Erro ao carregar identificação');
      })
      .finally(() => setCarregando(false));
  }, [id]);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setOk(false);
    setSalvando(true);
    try {
      await apiFetch(`/pessoas/${id}/identificacao`, {
        method: 'PUT',
        body: {
          nomeReal: nomeReal || undefined,
          cpf: cpf || undefined,
          endereco: endereco || undefined,
          telefone: telefone || undefined,
          dataNascimento: dataNascimento || undefined,
        },
      });
      setOk(true);
      setExistente(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao salvar identificação');
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <div className="pagina"><p>Carregando…</p></div>;

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Identificação de {singular} (dado sensível)</h1>
        <p className="subtitulo">Cifrado em repouso — visível apenas a Coordenação e Equipe técnica.</p>
        {erro && <p className="erro">{erro}</p>}
        {ok && <p className="sucesso">Salvo.</p>}
        <form onSubmit={enviar}>
          <label>
            Nome real {!existente && '(obrigatório na primeira gravação)'}
            <input value={nomeReal} onChange={(e) => setNomeReal(e.target.value)} required={!existente} />
          </label>
          <label>
            CPF
            <input value={cpf} onChange={(e) => setCpf(e.target.value)} />
          </label>
          <label>
            Endereço
            <input value={endereco} onChange={(e) => setEndereco(e.target.value)} />
          </label>
          <label>
            Telefone
            <input value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          </label>
          <label>
            Data de nascimento
            <input type="date" value={dataNascimento} onChange={(e) => setDataNascimento(e.target.value)} />
          </label>
          <button type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar identificação'}</button>
        </form>
      </div>
    </div>
  );
}
