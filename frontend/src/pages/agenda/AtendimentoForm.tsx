import { useState } from 'react';
import { ROTULOS_TIPO_ATENDIMENTO, TIPOS_ATENDIMENTO, type Pessoa, type TipoAtendimento } from '../../lib/types';

export interface ValoresAtendimento {
  pessoaId: string;
  tipo: TipoAtendimento;
  dataHoraLocal: string;
  profissionalNome: string;
  observacoes: string;
}

interface Props {
  valoresIniciais: ValoresAtendimento;
  /** null = pessoa fixa (edição): o backend não aceita trocar a pessoa de um atendimento. */
  pessoas: Pessoa[] | null;
  pessoaCodinome?: string;
  rotuloPessoa: string;
  rotuloEnviar: string;
  enviando: boolean;
  onEnviar: (valores: ValoresAtendimento) => void;
  onVoltar: () => void;
}

/** Compartilhado por criar e editar — a diferença entre os dois é só se a pessoa pode ser escolhida. */
export function AtendimentoForm({
  valoresIniciais,
  pessoas,
  pessoaCodinome,
  rotuloPessoa,
  rotuloEnviar,
  enviando,
  onEnviar,
  onVoltar,
}: Props) {
  const [valores, setValores] = useState(valoresIniciais);

  function alterar<K extends keyof ValoresAtendimento>(campo: K, valor: ValoresAtendimento[K]) {
    setValores((atuais) => ({ ...atuais, [campo]: valor }));
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    onEnviar(valores);
  }

  return (
    <form onSubmit={enviar}>
      <label>
        {rotuloPessoa}
        {pessoas ? (
          <select value={valores.pessoaId} onChange={(e) => alterar('pessoaId', e.target.value)} required>
            <option value="">— selecione —</option>
            {pessoas.map((pessoa) => (
              <option key={pessoa.id} value={pessoa.id}>{pessoa.codinome}</option>
            ))}
          </select>
        ) : (
          <input value={pessoaCodinome ?? ''} disabled />
        )}
      </label>
      <label>
        Tipo de atendimento
        <select value={valores.tipo} onChange={(e) => alterar('tipo', e.target.value as TipoAtendimento)}>
          {TIPOS_ATENDIMENTO.map((tipo) => (
            <option key={tipo} value={tipo}>{ROTULOS_TIPO_ATENDIMENTO[tipo]}</option>
          ))}
        </select>
      </label>
      <label>
        Data e hora
        <input
          type="datetime-local"
          value={valores.dataHoraLocal}
          onChange={(e) => alterar('dataHoraLocal', e.target.value)}
          required
        />
      </label>
      <label>
        Profissional
        <input
          value={valores.profissionalNome}
          onChange={(e) => alterar('profissionalNome', e.target.value)}
          placeholder='ex.: "Dra. Ana (psicóloga)"'
          required
        />
      </label>
      <label>
        Observações
        <input value={valores.observacoes} onChange={(e) => alterar('observacoes', e.target.value)} />
      </label>
      <div className="rodape-form">
        <button type="submit" disabled={enviando}>{enviando ? 'Salvando…' : rotuloEnviar}</button>
        <button type="button" className="secundario" onClick={onVoltar}>Voltar</button>
      </div>
    </form>
  );
}
