import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';

export function ConcluirOnboardingPage() {
  const { identidade } = useAuth();
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [carregando, setCarregando] = useState(false);

  async function concluir() {
    setErro(null);
    setCarregando(true);
    try {
      await apiFetch(`/organizacoes/${identidade!.organizacaoId}/concluir-onboarding`, { method: 'POST' });
      setOk(true);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro inesperado ao concluir onboarding');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="pagina">
      <div className="cartao">
        <h1>Concluir onboarding</h1>
        <p className="subtitulo">Marca a configuração inicial da organização como finalizada.</p>
        {erro && <p className="erro">{erro}</p>}
        {ok ? (
          <p className="sucesso">Onboarding concluído.</p>
        ) : (
          <button onClick={concluir} disabled={carregando}>{carregando ? 'Concluindo…' : 'Concluir onboarding'}</button>
        )}
      </div>
    </div>
  );
}
