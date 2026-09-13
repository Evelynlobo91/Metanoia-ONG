import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import type { Papel } from '../lib/types';
import { useAuth } from './AuthContext';

/** Guard só de UX (esconder telas que a conta não usa) — a autorização de verdade é sempre RolesGuard + RLS no backend. */
export function RequireAuth({ children, papeis }: { children: ReactNode; papeis?: Papel[] }) {
  const { identidade } = useAuth();

  if (!identidade) return <Navigate to="/login" replace />;
  if (papeis && !papeis.includes(identidade.papel)) {
    return (
      <div className="cartao">
        <h2>Acesso não disponível para este perfil</h2>
        <p>Sua conta ({identidade.papel}) não tem acesso de rotina a esta tela.</p>
      </div>
    );
  }
  return <>{children}</>;
}
