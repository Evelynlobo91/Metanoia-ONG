import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, ApiError } from '../../lib/api';
import type { CategoriaDespesa } from '../../lib/types';

export function NovaDespesaPage() {
  const navigate = useNavigate();
  const [categoria, setCategoria] = useState<CategoriaDespesa>('variavel');
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [dataDespesa, setDataDespesa] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch('/financeiro/despesas', {
        method: 'POST',
        body: {
          categoria,
          descricao,
          valor: Number(valor),
          dataDespesa: dataDespesa || undefined,
          observacoes: observacoes || undefined,
        },
      });
      navigate('/financeiro/despesas');
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao registrar despesa');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Registrar despesa</h1>
        <p className="subtitulo">Despesas fixas (ex.: aluguel, contas) ficam separadas das variáveis na prestação de contas.</p>
        {erro && <p className="erro">{erro}</p>}
        <form onSubmit={enviar}>
          <label>
            Categoria
            <select value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaDespesa)}>
              <option value="fixa">Fixa</option>
              <option value="variavel">Variável</option>
            </select>
          </label>
          <label>
            Descrição
            <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder='ex.: "Aluguel do imóvel"' required />
          </label>
          <label>
            Valor (R$)
            <input type="number" min="0.01" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} required />
          </label>
          <label>
            Data (deixe vazio para hoje)
            <input type="date" value={dataDespesa} onChange={(e) => setDataDespesa(e.target.value)} />
          </label>
          <label>
            Observações
            <input value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
          </label>
          <button type="submit" disabled={carregando}>{carregando ? 'Registrando…' : 'Registrar despesa'}</button>
        </form>
      </div>
    </div>
  );
}
