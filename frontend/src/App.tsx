import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { AppShell } from './components/AppShell';
import { TermosProvider } from './lib/termos';
import { ConfigurarMfaPage } from './pages/auth/ConfigurarMfaPage';
import { LoginPage } from './pages/auth/LoginPage';
import { HomePage } from './pages/HomePage';
import { ConfiguracoesPage } from './pages/configuracoes/ConfiguracoesPage';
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
                path="/configuracoes"
                element={
                  <RequireAuth papeis={['coordenacao_administracao']}>
                    <ConfiguracoesPage />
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
