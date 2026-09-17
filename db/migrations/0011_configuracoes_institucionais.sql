-- Issue #38: configurações institucionais (nome/logo/capa) por organização.
--
-- `logo_url`/`capa_url` (0001) eram só placeholders para o plano original de
-- guardar os arquivos num storage de objetos externo (MinIO/Backblaze B2,
-- ver #19) e manter aqui só a URL. #19 ainda não existe, e criar esse storage
-- só para duas imagens pequenas por organização seria infraestrutura
-- prematura — decisão explícita: guardar os bytes reprocessados (já sem EXIF,
-- já redimensionados pelo backend, ver OrganizacoesService) direto no
-- Postgres por enquanto, como já se faz com `pgcrypto`. Migrar para storage
-- de objetos quando #19 existir é uma migration nova, não muda a API.
--
-- Nenhuma policy de RLS nova é necessária para leitura/escrita autenticada —
-- `organizacao_leitura`/`organizacao_atualizacao` (0007) já cobrem as colunas
-- novas como qualquer outra coluna de `organizacao`. O desafio é o oposto:
-- servir logo/capa para quem NÃO está autenticado (ex.: tela de login) exige
-- ignorar a RLS de propósito — feito abaixo por uma função SECURITY DEFINER
-- estreita que devolve só as colunas de marca, nunca a linha inteira (nunca
-- expõe email_confirmacao_token_hash nem nenhum outro dado da organização).

begin;

alter table organizacao
    drop column logo_url,
    drop column capa_url,
    add column logo_dados bytea,
    add column logo_tipo_mime text,
    add column capa_dados bytea,
    add column capa_tipo_mime text;

create function organizacao_marca_publica(p_organizacao_id uuid)
returns table(nome text, logo_dados bytea, logo_tipo_mime text, capa_dados bytea, capa_tipo_mime text)
language sql
stable
security definer
set search_path = public
as $$
    select nome, logo_dados, logo_tipo_mime, capa_dados, capa_tipo_mime
      from organizacao
     where id = p_organizacao_id
       and status = 'ativa';
$$;

revoke all on function organizacao_marca_publica(uuid) from public;
grant execute on function organizacao_marca_publica(uuid) to app_runtime;

commit;
