# Revisão de controle de acesso ponta a ponta — #28

- **Status:** Achados críticos/altos corrigidos e re-testados
- **Data:** 2026-09-16
- **Referência:** issue #28, Plano de Desenvolvimento seção 5 (testes de acesso) e seção 8 (riscos)

## Escopo e método

Revisão de controle de acesso sobre o estado atual do backend (issues #6–#11 e #40 implementadas), com foco nos três vetores pedidos pela issue: **escalonamento de privilégio**, **IDOR** (acesso a recurso de outra organização/pessoa trocando IDs) e **exposição de dados em resposta de API**. Não houve aprovação para pentest ativo contra um ambiente de produção (não existe um ainda — o sistema está pré-go-live), então a revisão combinou:

1. **Checklist manual** — leitura de todos os controllers, guards, DTOs e policies de RLS, cruzando com a matriz de perfis do plano de desenvolvimento e do ADR 0001.
2. **Verificação empírica** — reprodução de cada hipótese de ataque contra um Postgres 16 descartável (Docker) com o schema completo aplicado, e contra a API real (NestJS) rodando localmente.
3. **Testes automatizados** — os achados corrigidos ganharam teste de regressão permanente (`auth.e2e-spec.ts`, `pessoas.e2e-spec.ts`) e a suíte completa (RLS + e2e) foi re-rodada do zero: **todos os 81 testes de e2e e as 27 asserções de RLS passam**.

## Achados

### 1. [CRÍTICO] IDOR cross-tenant via `pessoa_atendida.vaga_id`

**O quê:** `POST /pessoas` e `PATCH /pessoas/:id` aceitavam um campo `vagaId` livre, gravado direto na coluna `pessoa_atendida.vaga_id` (uma foreign key comum para `vaga(id)`). Foreign keys do Postgres **não são filtradas por Row-Level Security** — confirmado empiricamente: uma coordenação da organização A conseguiu inserir uma ficha com `vaga_id` apontando para uma vaga real da organização B, mesmo com toda a RLS de `pessoa_atendida`/`vaga` ativa e correta.

**Impacto:**
- Viola o princípio de isolamento entre organizações (ADR 0001, seção "riscos monitorados") — a organização A passa a manter uma referência estrutural para dentro de um recurso da organização B.
- Cria um oráculo de existência cross-tenant: tentar `POST /pessoas` com um `vagaId` adivinhado/vazado por outro canal confirma (201) ou nega (erro de constraint) se aquele UUID existe **em qualquer organização da plataforma**, não só na própria.
- Bypassa por completo a máquina de estados de `vaga.status`, que só é mantida corretamente pelas rotas dedicadas `/vagas/:id/ocupar` e `/liberar`.

**Correção:** removido o campo `vagaId` de `CriarPessoaDto` e `AtualizarPessoaDto`; `PessoasService.criar`/`atualizar` não gravam mais em `vaga_id` (o frontend nunca usava esse campo — vínculo com vaga sempre passou pela tela de Mapa de Vagas). Vínculo/desvínculo de vaga continua exclusivamente via `POST /vagas/:id/ocupar` e `/liberar`, que já validam posse via RLS antes de gravar.

**Teste de regressão:** `pessoas.e2e-spec.ts` — duas novas asserções provam que `vagaId` (inclusive apontando para vaga de outra organização) é ignorado tanto na criação quanto na atualização.

### 2. [ALTO] Mudança de papel/desativação não tinha efeito sobre sessão já aberta

**O quê:** `AuthService.refresh()` reemitia o access token usando `papel`/`organizacaoId` **gravados no próprio refresh token desde o login**, nunca reconsultados no banco. Uma mudança de perfil de acesso via `PATCH /usuarios/:id` (#11) — inclusive um rebaixamento deliberado de privilégio — não tinha efeito nenhum sobre uma sessão já aberta por até 30 dias (TTL do refresh token); só um login novo aplicaria o papel atual.

**Impacto:** escalonamento de privilégio residual — uma conta rebaixada de Coordenação para Voluntária, por exemplo, continuava recebendo access tokens de Coordenação a cada renovação (a cada 15min) enquanto não fizesse logout/login manual. Isso também generalizava de forma incompleta a garantia de "desativação revoga acesso imediatamente" construída em #11: cobria desativação total, mas não mudança de papel.

**Correção:** `refresh()` agora reconsulta `organizacao_id`, `papel` e `status` atuais da conta (via `app_auth_service`, mesma role usada no login) antes de reemitir qualquer token, e rejeita com 401 se a conta não estiver mais `ativa`. Uma mudança de papel ou uma desativação agora valem no próximo refresh (no máximo os 15min de vida do access token anterior), não só no próximo login.

**Teste de regressão:** `auth.e2e-spec.ts` — duas novas asserções provam que (a) o token emitido por um refresh reflete um papel alterado depois do login, e (b) refresh de uma conta desativada nesse meio-tempo é rejeitado.

### 3. [ALTO, hardening preventivo] Segredos JWT com fallback inseguro

**O quê:** `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` ausentes faziam a aplicação cair silenciosamente num valor padrão fixo no código-fonte (`apenas_para_dev_troque_em_producao_*`, visível a qualquer pessoa com acesso ao repositório). Não há evidência de que isso tenha sido usado em nenhum ambiente real — é um achado preventivo, não uma exploração confirmada.

**Impacto potencial:** se qualquer ambiente (produção incluída) subisse sem essas variáveis configuradas, qualquer pessoa poderia forjar um token com assinatura válida, qualquer `papel` (inclusive `platform_admin`) e qualquer `organizacaoId` — bypass completo de autenticação e autorização.

**Correção:** removido o fallback; a aplicação agora falha alto (erro claro) na primeira tentativa de assinar/verificar um token se a variável não estiver definida, em qualquer ambiente. Documentado em `backend/.env.example` (novo) e `backend/README.md`. Todos os specs de e2e já definiam essas variáveis explicitamente, então nenhum teste precisou mudar.

## Itens revisados sem achados

- **Guards de rota:** todo endpoint que não é explicitamente público (`onboarding` de organização, catálogo de tipos, login/refresh/logout/bootstrap de MFA) tem `JwtAuthGuard` + `RolesGuard` + `@Roles(...)` explícito — `RolesGuard` já falha fechado (nega) se `@Roles` não estiver declarado.
- **IDOR nos módulos `pessoas`, `vagas`, `usuarios`:** todo acesso por `:id` é re-verificado empiricamente — cross-tenant sempre retorna 404/0 linhas via RLS (`pessoa_atendida`, `pessoa_atendida_identificacao`, `vaga`, `usuario`, `sessao_refresh_token`), nunca 403 revelando existência do recurso em outra organização.
- **Escalonamento de privilégio via `usuarios`:** `papel` nunca aceita `platform_admin` na criação/edição (`PAPEIS_ATRIBUIVEIS_PELA_ORGANIZACAO`, DTO), com o `chk_platform_admin_sem_organizacao` do banco como segunda camada. Confirmado por teste (#11).
- **Exposição de dados por perfil:** `pessoa_atendida_identificacao` nunca é selecionada para voluntária/financeiro (nem pelo guard, nem pela query, nem pela RLS — três camadas independentes); listagem de vagas nunca inclui `ocupante` para voluntária.
- **Injeção de SQL:** toda query usa parâmetros bind (`$1, $2, ...`); as únicas interpolações de template string são constantes numéricas internas (TTLs), nunca dado de requisição.
- **Mass assignment:** `ValidationPipe({ whitelist: true })` global remove qualquer campo não declarado no DTO (ex.: não é possível mover uma pessoa/vaga para outra organização injetando `organizacaoId` no corpo — o valor real sempre vem de `claims`, nunca do body).
- **Enumeração de conta:** login nunca distingue "conta não existe" de "senha errada" na mensagem.

## Recomendações não bloqueantes (não corrigidas nesta rodada)

Nenhuma classificada como crítica/alta o bastante para bloquear o MVP, mas registradas para as próximas fases:

- **Refresh token em `localStorage` (frontend):** access e refresh token ficam em `localStorage`, acessível a qualquer script que rode no mesmo domínio. Hoje não há nenhum vetor de XSS identificado no frontend (sem `dangerouslySetInnerHTML`/`innerHTML`/`eval`), então não é uma exploração confirmada — mas é uma amplificação de risco caso um XSS apareça no futuro. Migrar o refresh token para cookie `httpOnly`/`Secure`/`SameSite` é a correção padrão; envolve CSRF e mudança de contrato com o frontend, então fica como item de arquitetura para revisão em conjunto com #25 (TLS/headers) antes do go-live.
- **`:id` de rota sem `ParseUUIDPipe`:** um `id` mal formado gera erro de sintaxe do Postgres em vez de um 400 limpo. Não vaza dado sensível (Nest devolve 500 genérico por padrão), mas é uma robustez a melhorar.
- **Gestão de chave do `pgcrypto`** (`PGCRYPTO_KEY`) tem o mesmo padrão de fallback de desenvolvimento hoje — deliberadamente fora do escopo desta issue, já rastreado em #26.

## Conclusão

Dois achados críticos/altos de controle de acesso corrigidos e cobertos por teste de regressão automatizado; um hardening preventivo aplicado. Suíte completa (RLS + e2e) passa do zero após as correções: **27 asserções de RLS + 81 testes e2e**. Critério de aceite da issue ("nenhum achado crítico ou alto em aberto") atendido para o estado atual do backend — revisar de novo a cada novo módulo que grave uma foreign key entre tabelas com RLS diferente (mesma classe do achado 1).
