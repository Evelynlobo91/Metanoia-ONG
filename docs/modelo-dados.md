# Modelo de dados

Referência: [ADR 0001](./adr/0001-multi-tenancy-e-autonomia.md), issues #2 e #6.

Este documento cobre o diagrama entidade-relacionamento, a classificação de sensibilidade dos campos (LGPD) e a matriz de acesso preliminar. O schema SQL correspondente à parte de MVP está em [`/db/migrations/0001_schema_inicial.sql`](../db/migrations/0001_schema_inicial.sql).

## Escopo implementado agora (MVP) vs. planejado

Implementado no schema inicial: `organizacao`, `tipo_organizacao`, `tipo_organizacao_termo_padrao`, `organizacao_termo`, `usuario`, `pessoa_atendida`, `pessoa_atendida_identificacao`, `vaga`.

Adicionado na Fase 2: `doacao` e `despesa` (#15, migration 0012) e `atendimento` (#16, migration 0013, junto com `pessoa_atendida.responsavel_id`). Na Fase 4: `auditoria` (#24, migration 0014; ver seção [Auditoria](#auditoria-24-migration-0014)).

Ainda não modelado (fica para quando as respectivas fases forem implementadas — #17, #19, #20): `documento` institucional/jurídico, `encaminhamento`. Vão seguir o mesmo princípio: `organizacao_id` obrigatório + RLS desde a criação.

## Diagrama entidade-relacionamento (MVP)

```mermaid
erDiagram
    TIPO_ORGANIZACAO ||--o{ TIPO_ORGANIZACAO_TERMO_PADRAO : sugere
    TIPO_ORGANIZACAO ||--o{ ORGANIZACAO : classifica
    ORGANIZACAO ||--o{ ORGANIZACAO_TERMO : personaliza
    ORGANIZACAO ||--o{ USUARIO : emprega
    ORGANIZACAO ||--o{ PESSOA_ATENDIDA : atende
    ORGANIZACAO ||--o{ VAGA : mantém
    PESSOA_ATENDIDA ||--o| PESSOA_ATENDIDA_IDENTIFICACAO : identifica
    PESSOA_ATENDIDA |o--o| VAGA : ocupa
    USUARIO |o--o{ PESSOA_ATENDIDA : "é responsável por"
    PESSOA_ATENDIDA ||--o{ ATENDIMENTO : agenda

    TIPO_ORGANIZACAO {
        uuid id PK
        text chave
        text nome_exibicao
        text descricao
    }
    TIPO_ORGANIZACAO_TERMO_PADRAO {
        uuid id PK
        uuid tipo_organizacao_id FK
        text chave_termo
        text valor_padrao
    }
    ORGANIZACAO {
        uuid id PK
        text nome
        text slug
        uuid tipo_organizacao_id FK
        bytea logo_dados "reprocessada, sem EXIF — ver #38"
        text logo_tipo_mime
        bytea capa_dados "reprocessada, sem EXIF — ver #38"
        text capa_tipo_mime
        text status
        smallint onboarding_etapa
        boolean onboarding_concluido
    }
    ORGANIZACAO_TERMO {
        uuid id PK
        uuid organizacao_id FK
        text chave_termo
        text valor
    }
    USUARIO {
        uuid id PK
        uuid organizacao_id FK "nulo apenas para platform_admin"
        text email
        text senha_hash
        text papel
        boolean mfa_habilitado
        text status
    }
    PESSOA_ATENDIDA {
        uuid id PK
        uuid organizacao_id FK
        text codinome
        text status
        uuid vaga_id FK
        uuid responsavel_id FK "equipe_tecnica; só coordenação altera — ver #16"
    }
    ATENDIMENTO {
        uuid id PK
        uuid organizacao_id FK
        uuid pessoa_atendida_id FK
        text tipo "psicologia, juridico, social, outro"
        timestamptz data_hora
        text profissional_nome
        text status "agendado, cancelado"
        text observacoes
    }
    PESSOA_ATENDIDA_IDENTIFICACAO {
        uuid id PK
        uuid pessoa_atendida_id FK
        uuid organizacao_id FK
        bytea nome_real_cifrado
        bytea cpf_cifrado
        bytea endereco_cifrado
        bytea telefone_cifrado
        bytea data_nascimento_cifrado
    }
    VAGA {
        uuid id PK
        uuid organizacao_id FK
        text identificador
        text status
    }
```

`PESSOA_ATENDIDA` é o nome neutro no banco para o que a tela chama de "acolhida", "animal resgatado" ou "beneficiário" conforme o `dicionario_termos` da organização (#39) — o nome de tabela nunca aparece para quem usa o sistema.

`logo_dados`/`capa_dados` (#38): guardados como `bytea` no próprio Postgres por decisão explícita, não no storage de objetos (MinIO/B2) cogitado originalmente na issue — não faz sentido introduzir esse storage só para duas imagens pequenas por organização antes de #19 (documentos jurídicos) precisar dele de verdade. Isolamento entre organizações já é garantido pela própria RLS de `organizacao`, sem depender de prefixo de pasta. Migrar para storage de objetos quando #19 existir é uma migration nova, não uma mudança de API.

## Classificação de sensibilidade

| Campo | Classificação (LGPD) | Cifrado (pgcrypto) | Pseudonimizado |
|---|---|---|---|
| `organizacao.nome`, `slug`, `logo_dados`, `capa_dados` | Público (servido sem autenticação, ver #38) | Não | — |
| `usuario.email` | Dado pessoal | Não (necessário para login/contato) | — |
| `usuario.senha_hash` | Sensível de segurança | Hash (argon2), nunca reversível | — |
| `pessoa_atendida.codinome` | Interno | Não | Sim — é o próprio pseudônimo |
| `pessoa_atendida.status` | Interno | Não | — |
| `pessoa_atendida_identificacao.nome_real_cifrado` | Dado pessoal sensível | Sim | — |
| `pessoa_atendida_identificacao.cpf_cifrado` | Dado pessoal sensível | Sim | — |
| `pessoa_atendida_identificacao.endereco_cifrado` | Dado pessoal sensível | Sim | — |
| `pessoa_atendida_identificacao.telefone_cifrado` | Dado pessoal sensível | Sim | — |
| `pessoa_atendida_identificacao.data_nascimento_cifrado` | Dado pessoal sensível | Sim | — |
| `organizacao_termo.valor` | Interno | Não | — |
| `atendimento.tipo`, `data_hora`, `profissional_nome` | Dado pessoal sensível por inferência (revela que a pessoa recebe acompanhamento psicológico/jurídico) | Não — protegido pela RLS por responsável | Sim — exibido só com o codinome |
| `atendimento.observacoes` | Dado pessoal sensível (texto livre) | Não — candidato a cifragem em #26 | — |

Chave de cifragem (`pgcrypto`) fica fora do banco, gerida via segredo de aplicação — auditoria de chaves é objeto da issue #26, ainda não implementada.

## Auditoria (#24, migration 0014)

A tabela `auditoria` registra quem leu ou alterou dados da organização, e quando.

- **Escrita** (criação, alteração, exclusão): registrada por trigger em `organizacao`, `organizacao_termo`, `usuario`, `pessoa_atendida`, `pessoa_atendida_identificacao`, `vaga`, `atendimento`, `doacao` e `despesa`. Nenhum service novo escapa do registro por esquecimento.
- **Leitura**: o Postgres não tem trigger de `SELECT`. O backend chama `registrar_leitura()` na mesma transação, ao listar fichas, ao abrir a identificação e ao consultar atendimentos.
- **Só nomes de campo, nunca valores.** O log guarda `campos = {codinome, status}`, não o conteúdo. Ele não pode virar uma cópia paralela dos dados sensíveis que existe para proteger.
- **Append-only.** `app_runtime` só tem `SELECT`. A inserção passa por funções `SECURITY DEFINER`, que tiram autor, papel e organização da sessão; o chamador não consegue registrar em nome de outra pessoa. Um trigger barra `UPDATE`, `DELETE` e `TRUNCATE` de qualquer role, inclusive do dono das tabelas.
- **Consulta**: apenas a Coordenação/Administração da própria organização (RLS + `RolesGuard`).
- **Retenção: 5 anos**, alinhada ao prazo prescricional de reparação civil, que também cobre pretensões ligadas à LGPD. `expurgar_auditoria()` recusa prazos menores, e a aplicação não tem permissão para executá-la: o expurgo fica na manutenção agendada (#29/#35).
- **Fora do modelo de ameaça:** o superusuário do cluster, que pode desabilitar triggers. É o mesmo limite da RLS com `FORCE`.

## Estratégia de pseudonimização

Toda `pessoa_atendida` tem `codinome` como identificador padrão em telas e relatórios. Os dados que permitem identificação real (`pessoa_atendida_identificacao`) ficam em tabela separada, com RLS mais restritivo (ver abaixo) — não é uma coluna a mais na mesma tabela, é uma tabela à parte, para que restringir o acesso a identificação não dependa de mascarar colunas em toda query.

## Matriz de acesso preliminar (dentro de uma mesma organização)

| Recurso | Coordenação/Administração | Equipe técnica | Voluntária de plantão | Financeiro/Doações |
|---|---|---|---|---|
| `pessoa_atendida` (codinome, status) | Total | Total | Leitura | Sem acesso |
| `pessoa_atendida_identificacao` | Total | Total | **Sem acesso** | Sem acesso |
| `vaga` | Total | Total | Leitura/atualização de ocupação | Sem acesso |
| `usuario` (equipe da própria organização) | Total | Leitura da própria conta | Leitura da própria conta | Leitura da própria conta |
| `organizacao_termo` / marca | Escrita | Leitura | Leitura | Leitura |
| `pessoa_atendida.responsavel_id` | Escrita | Leitura (não altera — trigger da 0013) | Sem acesso | Sem acesso |
| `atendimento` | Total da organização | **Só de pessoas sob sua responsabilidade** | Sem acesso | Sem acesso |
| `auditoria` | Leitura da própria organização | Sem acesso | Sem acesso | Sem acesso |

Esta matriz é reforçada em duas camadas: RBAC na aplicação (#8) e RLS no banco (#6) — nenhuma das duas sozinha é suficiente.

## Catálogo `tipo_organizacao` (seed inicial)

Para validar que o modelo não ficou enviesado para um único caso de uso, o schema inicial já semeia dois tipos com terminologia própria, além de um genérico. A migration 0015 acrescentou o lar de idosos:

| `chave` | `nome_exibicao` | Termo para `pessoa_atendida` | Termo para `vaga` |
|---|---|---|---|
| `violencia_domestica` | Acolhimento — violência doméstica | Acolhida | Vaga/leito |
| `protecao_animal` | Proteção animal | Animal resgatado | Baia/gaiola |
| `lar_idosos` | Lar de idosos (migration 0015, #65) | Residente | Quarto/leito |
| `generico` | Genérico / outro | Beneficiário | Vaga |
