-- Mesma classe de lacuna das migrations 0005/0006, agora em `organizacao`
-- (encontrada implementando #40): a política original (`organizacao_isolamento`,
-- 0002) cobria todos os comandos sem checar o perfil — qualquer usuária da
-- própria organização (inclusive voluntária ou financeiro) poderia em tese
-- alterar nome/slug/logo da organização via UPDATE direto. Só Coordenação/
-- Administração deveria poder editar a organização (ver #38/#39).
--
-- Também adiciona os campos de confirmação de e-mail do onboarding (#40) e o
-- GRANT/política de UPDATE que a role app_onboarding precisa para marcar a
-- organização como `ativa` depois da confirmação.

begin;

alter table organizacao
    add column email_confirmacao_token_hash text,
    add column email_confirmacao_expira_em timestamptz;

drop policy if exists organizacao_isolamento on organizacao;

create policy organizacao_leitura on organizacao
    for select
    using (id = app_current_organizacao_id());

create policy organizacao_atualizacao on organizacao
    for update
    using (
        id = app_current_organizacao_id()
        and app_current_papel() = 'coordenacao_administracao'
    );

-- app_onboarding só pode ativar uma organização ainda pendente — nunca tocar
-- numa já ativa (escopo mínimo, mesmo raciocínio da política de leitura
-- equivalente em 0002).
grant update on organizacao to app_onboarding;

-- USING decide quais linhas a role pode mirar (só as ainda pendentes);
-- WITH CHECK precisa ser explícito e diferente aqui, porque o propósito
-- exato deste UPDATE é mudar `status` PARA 'ativa' — se não fosse
-- explicitado, o Postgres usaria a mesma expressão do USING como WITH
-- CHECK por padrão, e a própria linha resultante (já 'ativa') se
-- autobloquearia por não satisfazer mais `status = 'pendente'`.
create policy organizacao_atualizacao_servico_onboarding on organizacao
    for update
    using (current_user = 'app_onboarding' and status = 'pendente')
    with check (current_user = 'app_onboarding');

commit;
