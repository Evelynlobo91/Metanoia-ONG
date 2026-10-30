import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { AppShell } from './components/AppShell';
import { TermosProvider } from './lib/termos';
import { AgendaPage } from './pages/agenda/AgendaPage';
import { AuditoriaPage } from './pages/auditoria/AuditoriaPage';
import { EditarAtendimentoPage } from './pages/agenda/EditarAtendimentoPage';
import { NovoAtendimentoPage } from './pages/agenda/NovoAtendimentoPage';
import { ConfigurarMfaPage } from './pages/auth/ConfigurarMfaPage';
import { LoginPage } from './pages/auth/LoginPage';
import { HomePage } from './pages/HomePage';
import { ConfiguracoesPage } from './pages/configuracoes/ConfiguracoesPage';
import { ListaDespesasPage } from './pages/financeiro/ListaDespesasPage';
import { ListaDoacoesPage } from './pages/financeiro/ListaDoacoesPage';
import { NovaDespesaPage } from './pages/financeiro/NovaDespesaPage';
import { NovaDoacaoPage } from './pages/financeiro/NovaDoacaoPage';
import { RelatorioPage } from './pages/financeiro/RelatorioPage';
import { ConcluirOnboardingPage } from './pages/onboarding/ConcluirOnboardingPage';
import { CriarOrganizacaoPage } from './pages/onboarding/CriarOrganizacaoPage';
import { TermosPage } from './pages/onboarding/TermosPage';
import { VerificarEmailPage } from './pages/onboarding/VerificarEmailPage';
import { EditarPessoaPage } from './pages/pessoas/EditarPessoaPage';
import { IdentificacaoPessoaPage } from './pages/pessoas/IdentificacaoPessoaPage';
import { ListaPessoasPage } from './pages/pessoas/ListaPessoasPage';
import { NovaPessoaPage } from './pages/pessoas/NovaPessoaPage';
import { EditarUsuarioPage } from './pages/usuarios/EditarUsuarioPage';
import { ListaUsuariosPage } from './pages/usuarios/ListaUsuariosPage';
import { NovoUsuarioPage } from './pages/usuarios/NovoUsuarioPage';
import { MapaVagasPage } from './pages/vagas/MapaVagasPage';
import { NovaVagaPage } from './pages/vagas/NovaVagaPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <TermosProvider>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/mfa/configurar" element={<ConfigurarMfaPage />} />
              <Route path="/onboarding/nova-organizacao" element={<CriarOrganizacaoPage />} />
              <Route path="/onboarding/verificar-email" element={<VerificarEmailPage />} />

              <Route
                path="/onboarding/termos"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <TermosPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/onboarding/concluir"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <ConcluirOnboardingPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/pessoas"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao']}>
                    <ListaPessoasPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/pessoas/nova"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica']}>
                    <NovaPessoaPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/pessoas/:id"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica']}>
                    <EditarPessoaPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/pessoas/:id/identificacao"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica']}>
                    <IdentificacaoPessoaPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/agenda"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica']}>
                    <AgendaPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/agenda/novo"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica']}>
                    <NovoAtendimentoPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/agenda/:id"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica']}>
                    <EditarAtendimentoPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/vagas"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao']}>
                    <MapaVagasPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/vagas/nova"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <NovaVagaPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/usuarios"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <ListaUsuariosPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/usuarios/nova"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <NovoUsuarioPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/usuarios/:id"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <EditarUsuarioPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/auditoria"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <AuditoriaPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/configuracoes"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <ConfiguracoesPage />
                  </RequireAuth>
                }
              />

              <Route
                path="/financeiro/doacoes"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'financeiro_doacoes']}>
                    <ListaDoacoesPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/financeiro/doacoes/nova"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'financeiro_doacoes']}>
                    <NovaDoacaoPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/financeiro/despesas"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'financeiro_doacoes']}>
                    <ListaDespesasPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/financeiro/despesas/nova"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'financeiro_doacoes']}>
                    <NovaDespesaPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/financeiro/relatorio"
                element={
                  <RequireAuth papeis={['coordenacao_administracao', 'financeiro_doacoes']}>
                    <RelatorioPage />
                  </RequireAuth>
                }
              />
            </Route>
          </Routes>
        </TermosProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
