# ADR 0001 — Estratégia de multi-tenancy e modelo de autonomia por organização

- **Status:** Aceito
- **Data:** 2026-09-06
- **Relacionado:** #2, #3, #6, #7, #8, #11, #38, #39, #40

## Contexto

A plataforma Metanoia deixou de ser um sistema dedicado a uma única ONG e passou a atender qualquer organização social (acolhimento a mulheres em situação de violência doméstica, proteção animal, assistência a pessoas em situação de rua, e outras não previstas hoje), todas na mesma instância. Isso exige decidir, antes de qualquer código de dados ou de acesso:

1. Como os dados de organizações diferentes ficam isolados entre si.
2. Como o sistema resolve "de qual organização é esta requisição".
3. Até onde vai a autonomia de cada organização para se configurar sozinha, sem depender de quem desenvolve ou opera a plataforma, sem abrir mão de segurança.

Esta decisão é pré-requisito de #6 (RLS), #7/#8 (autenticação e RBAC), #19 (storage), #29 (backup), #35 (deploy) e #40 (onboarding).

## Decisão

### 1. Isolamento de dados: banco único, `organizacao_id` + Row-Level Security

Todas as organizações compartilham o mesmo banco PostgreSQL. Toda tabela que armazena dado de uma organização tem `organizacao_id` obrigatório e indexado. O isolamento é garantido por **Row-Level Security no banco**, não apenas por filtro na camada de aplicação — a aplicação pode ter bugs de autorização; o banco é a última linha de defesa.

Alternativa descartada: schema ou banco por organização. Mais isolado, mas caro de operar (migrations, backup, monitoramento multiplicados por organização) para uma plataforma pensada para várias ONGs pequenas com orçamento restrito. Fica registrado como opção futura caso uma organização específica exija isolamento físico (ex.: por contrato ou por exigência legal).

### 2. Resolução de tenant: subdomínio por organização

Cada organização recebe um subdomínio próprio a partir de um slug único (`<slug>.metanoia.app`), definido no onboarding (#40) e alterável depois pela própria organização (com checagem de unicidade). O subdomínio é o que resolve qual `organizacao_id` uma requisição pertence, antes mesmo do login.

Reatribuição de subdomínio por disputa ou suspeita de fraude não é self-service — exige ação de Platform Admin (ver seção 4), sempre com registro em log de auditoria.

### 3. Terminologia: dicionário de rótulos, catálogo de tipos como sugestão, nunca como amarra

O catálogo `tipo_organizacao` (violência doméstica, proteção animal, situação de rua, genérico, etc.) é curado pela plataforma e serve só para **pré-preencher** o dicionário de termos no onboarding. Toda organização pode sobrescrever qualquer rótulo individualmente, incluindo escolher "genérico/outro" e definir os termos do zero. A curadoria do catálogo em si (adicionar um tipo novo à lista de sugestões) é decisão de produto da plataforma, não de uma organização individual — evita que o catálogo vire uma lista incontrolável, sem limitar a liberdade de nenhuma organização sobre seus próprios rótulos.

### 4. Dois níveis de papel: Platform Admin vs. Coordenação/Administração da organização

O RBAC de #8 (Coordenação/Administração, Equipe técnica, Voluntária de plantão, Financeiro/Doações) é **inteiramente escopado a uma organização**. Nenhum desses papéis enxerga ou afeta outra organização.

Passa a existir um papel adicional, separado, de **Platform Admin** (equipe que opera a Metanoia): não faz parte do RBAC de nenhuma organização, não tem acesso de rotina a dados operacionais de nenhuma ONG, e existe só para: curadoria do catálogo `tipo_organizacao`, resposta a incidentes, resolução de disputas de subdomínio, e observabilidade de infraestrutura. É o papel de maior risco do sistema — precisa de MFA obrigatório e auditoria reforçada desde o primeiro dia (impacto em #7 e #8).

### 5. Autonomia máxima da organização dentro de fronteiras fixas de segurança

Princípio geral: **tudo que é sobre a própria organização é self-service; tudo que é sobre segurança do sistema como um todo é fixo pela plataforma e nunca exposto como configuração.**

| Área | Controle da organização (self-service) | Controle da plataforma (fixo, não configurável) |
|---|---|---|
| Criação da organização (onboarding) | Sim, sem aprovação manual por padrão (#40) | Rate limit / verificação de e-mail para mitigar abuso |
| Marca (nome, logo, capa) | Total | — |
| Terminologia (dicionário de termos) | Total, mesmo fora do tipo sugerido | Catálogo de tipos sugeridos (curadoria) |
| Equipe interna (convite, papel, desativação) | Total, dentro da própria organização | Não pode criar papel com escopo fora da própria organização; não pode se autopromover a Platform Admin |
| Módulos habilitados (financeiro, agenda, etc.) | Liga/desliga por organização | O módulo em si é entregue pela plataforma |
| Direitos LGPD (exportação/exclusão dos próprios dados) | Total, self-service | — |
| Subdomínio/slug | Escolhe e altera livremente (com checagem de unicidade) | Reatribuição por disputa/fraude exige Platform Admin com trilha de auditoria |
| Políticas de RLS / isolamento entre organizações | Não editável, não visível como configuração | 100% fixo pela plataforma |
| Criptografia de campos sensíveis / rotação de chaves | Não editável | 100% fixo pela plataforma |
| Log de auditoria | Pode consultar o próprio log | Append-only; plataforma garante integridade, ninguém edita ou apaga |
| Requisitos obrigatórios (MFA para perfil administrativo, HTTPS, política de senha) | Não pode desativar | Fixos pela plataforma, sem opção de "desligar" por conveniência |

## Consequências

- #7 e #8 precisam contemplar o papel de Platform Admin como uma dimensão separada do RBAC por organização, com MFA obrigatório e testes de autorização garantindo que esse papel **não** concede acesso de rotina a dados operacionais de nenhuma organização.
- #40 (onboarding) é o único caminho de criação de organização — não há fluxo de criação manual por Platform Admin no caminho normal, reforçando a autonomia self-service.
- Qualquer nova funcionalidade só deve virar "configuração da organização" se estiver de fato na metade esquerda da tabela acima; funcionalidades de segurança nunca devem virar toggle exposto a uma organização, mesmo a pedido de uma coordenação específica.

## Alternativas consideradas

- **Banco/schema por organização**: mais isolado fisicamente, descartado nesta fase por custo operacional incompatível com várias ONGs pequenas e equipe reduzida. Reavaliar apenas se uma organização específica exigir isolamento físico por contrato.
- **Aprovação manual de toda organização nova**: mais controle sobre quem entra na plataforma, mas contradiz o objetivo de autonomia máxima pedido pela coordenação. Optou-se por rate limiting e verificação de e-mail no onboarding em vez de aprovação humana.
