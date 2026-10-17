# ADR 0002: Stack confirmada, autenticação própria e migrations versionadas

- **Status:** Aceito
- **Data:** 2026-10-17
- **Relacionado:** #3, #6, #7, #14, #35, #5

## Contexto

A #3 deixou quatro pontos em aberto depois do [ADR 0001](0001-multi-tenancy-e-autonomia.md): confirmar a stack, escolher entre Auth0 e autenticação própria, escolher a hospedagem e avaliar low-code para módulos não sensíveis. A #6 ainda aguardava "migrations versionadas (TypeORM/Prisma)", travada por essa mesma decisão.

Quando este ADR foi escrito, os módulos do MVP e da Fase 2 já estavam implementados. Parte das decisões, portanto, registra o que o código já mostrou que funciona.

## Decisão

### 1. Stack

| Camada | Escolha | Observação |
|---|---|---|
| Frontend | React + TypeScript + Vite | O plano previa Tailwind, mas o projeto usa um CSS próprio, pequeno (`frontend/src/index.css`). Não há ganho que justifique migrar agora. |
| Backend | Node.js + NestJS 11 | Guards de RBAC (#8) e validação com `class-validator`. |
| Dados | PostgreSQL 16 | RLS com `FORCE` como fronteira de isolamento (ADR 0001) e `pgcrypto` para os campos cifrados. |

### 2. Autenticação: própria (JWT + argon2), não Auth0

Decidida na prática pela #7 e mantida:
- **Os dois níveis de papel do ADR 0001** (papel na organização e `platform_admin`) ficam nas *claims* que o próprio backend emite e são lidos pelo `TenantContextService`, que preenche `app.current_*` para a RLS. Com um IdP externo, a RLS passaria a depender do formato de token de terceiros.
- **Sem dado pessoal em SaaS estrangeiro:** o e-mail das usuárias e o vínculo com organizações que atendem pessoas em risco ficam no próprio banco (seção Segurança/LGPD da #3).
- **Custo zero e sem limite de usuários ativos**, o que importa para várias ONGs pequenas na mesma instância.
- **Custo assumido:** a manutenção fica conosco (rotação de refresh token, bloqueio por tentativas, MFA). Esses pontos já têm testes (#7, #13) e passaram pela revisão #28.

### 3. Migrations: executor próprio sobre SQL puro, não TypeORM/Prisma

`backend/scripts/migrar.js`, com o comando `npm run db:migrar`:
- As 13 migrations existentes são **SQL escrito à mão**, com policies de RLS, funções `SECURITY DEFINER`, triggers e `FORCE ROW LEVEL SECURITY`. Um ORM geraria o DDL básico, mas tudo o que importa para a segurança continuaria em SQL manual, e os dois formatos conviveriam.
- O backend não usa ORM (`pg` direto, com `TenantContextService`). Adotar Prisma ou TypeORM só para migrations traria uma dependência pesada para resolver um problema pequeno.
- **O que o executor garante:** ordem por prefixo numérico; registro em `schema_migracao` com checksum sha256 (fim de linha normalizado, por causa do autocrlf no Windows); recusa rodar se uma migration já aplicada foi editada ou se o banco tem registro de arquivo que sumiu do repositório; `--baseline` para bancos montados à mão; `--recriar` restrito a nomes `*_test`/`*_rls`, para nunca apagar dev ou produção por engano.
- **Fora do escopo:** rollback automático. Corrige-se com uma migration nova, o mesmo modelo que o projeto já seguia (ex.: 0005, 0009).

### 4. Hospedagem: critérios definidos, provedor em aberto

O provedor depende de parceria ou orçamento (#5). Até lá, a #14/#35 entrega a infraestrutura **pronta e testada localmente, sem publicar**: compose de produção, proxy com HTTPS automático e monitoramento. O provedor escolhido precisa atender:
- uma instância compartilhada por todas as organizações (ADR 0001), com Postgres 16 gerenciado ou em volume persistente com backup cifrado (#29);
- suporte a subdomínio curinga (`*.metanoia.app`) com TLS, por causa da resolução de tenant do ADR 0001;
- dados em região com garantias compatíveis com a LGPD, de preferência no Brasil;
- custo fixo baixo e previsível. Uma VPS econômica rodando o compose de produção atende a tudo isso; Railway e Render atendem, mas o curinga de subdomínio depende do plano.

### 5. Low-code (Airtable, Baserow, NocoDB): não adotar

A motivação era acelerar o MVP, e ele já foi entregue no código principal. Os módulos que ainda faltam (encaminhamentos, plantões, documentos, indicadores) cruzam com `pessoa_atendida` ou com a RLS por organização. Colocá-los numa ferramenta externa quebraria o isolamento do ADR 0001 e espalharia dado sensível. Decisão: não adotar. Se um dia uma organização quiser uma planilha auxiliar sem dado pessoal, a avaliação é por caso.

## Consequências

- A #6 deixa de depender da #3 para as migrations. Dev, testes e CI usam o mesmo comando (`npm run db:migrar`).
- Qualquer edição numa migration já aplicada passa a quebrar o deploy de propósito, em vez de passar despercebida.
- A escolha de provedor continua sendo a única decisão de arquitetura pendente da #3. Ela sai na #5, sem bloquear nenhuma issue de código.
