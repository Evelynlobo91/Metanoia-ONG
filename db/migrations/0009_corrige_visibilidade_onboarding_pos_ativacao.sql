-- Bug real encontrado rodando os testes e2e do #40 contra um Postgres de
-- verdade (a suíte SQL de RLS não pegou isso, porque nunca exercia a
-- transição de status em si): TODA confirmação de e-mail falhava com
-- "a nova linha viola a política de segurança no nível de linha da tabela
-- organizacao".
--
-- Causa: a única policy de SELECT que dá visibilidade a app_onboarding
-- (organizacao_leitura_servico_onboarding, 0002) exige status = 'pendente'.
-- O Postgres exige que a linha resultante de um UPDATE também satisfaça
-- alguma policy de SELECT aplicável, além do WITH CHECK da própria policy de
-- UPDATE — não só esta última (já corrigida em 0007 para não se
-- autobloquear). Como o UPDATE de ativação muda status para 'ativa' na
-- mesma linha, a organização deixava de ser visível a app_onboarding no
-- instante exato da ativação, e o UPDATE inteiro era rejeitado.
--
-- Uma primeira tentativa de correção alargou organizacao_leitura_servico_onboarding
-- para não depender mais de status — mas isso quebra o invariante de menor
-- privilégio que esta role existe para garantir (ADR 0001, 0002, 0007):
-- app_onboarding NUNCA deve enxergar uma organização já ativa, nem a que ela
-- mesma acabou de criar. Alargar a policy de SELECT faria exatamente isso,
-- de forma permanente, para toda organização que já passou por onboarding.
--
-- Fix correto: a transição pendente -> ativa roda numa função SECURITY
-- DEFINER, estreita (só este UPDATE, parametrizado só pelo hash do token),
-- de propriedade do dono da tabela (que já é isento de RLS em qualquer
-- ambiente — é quem roda as próprias migrations). app_onboarding só ganha
-- EXECUTE nela, nunca UPDATE direto na linha após ela virar 'ativa'. Assim
-- a policy de SELECT de app_onboarding continua exatamente como antes
-- (status = 'pendente'), sem nenhum alargamento de visibilidade.

begin;

create function ativar_organizacao_onboarding(p_token_hash text)
returns table(id uuid, slug text)
language sql
security definer
set search_path = public
as $$
    update organizacao
       set status = 'ativa',
           email_confirmacao_token_hash = null,
           email_confirmacao_expira_em = null
     where email_confirmacao_token_hash = p_token_hash
       and email_confirmacao_expira_em > now()
       and status = 'pendente'
     returning id, slug;
$$;

revoke all on function ativar_organizacao_onboarding(text) from public;
grant execute on function ativar_organizacao_onboarding(text) to app_onboarding;

commit;
