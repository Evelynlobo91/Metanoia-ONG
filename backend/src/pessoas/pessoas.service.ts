import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { AtualizarPessoaDto } from './dto/atualizar-pessoa.dto';
import { CriarPessoaDto } from './dto/criar-pessoa.dto';
import { UpsertIdentificacaoDto } from './dto/upsert-identificacao.dto';
import { chaveCifragem } from './pgcrypto.util';

@Injectable()
export class PessoasService {
  constructor(private readonly tenantContext: TenantContextService) {}

  /**
   * Nunca seleciona nenhuma coluna de `pessoa_atendida_identificacao` — a
   * voluntária de plantão não recebe esses campos porque a query em si não
   * os busca, não só porque o RLS (#6) os filtraria depois. Duas camadas
   * independentes, não uma dependendo da outra.
   */
  async listar(claims: TenantClaims) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        'select id, codinome, status from pessoa_atendida order by criado_em',
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async criar(claims: TenantClaims, dto: CriarPessoaDto) {
    await this.tenantContext.begin(claims);
    try {
      // Checagem explícita (mensagem 403 limpa) além do RLS (#40, migration
      // 0008), que rejeitaria o INSERT de qualquer forma — mas com um erro
      // de banco não tratado, não um HttpException legível.
      const org = await this.tenantContext.query<{ status: string }>('select status from organizacao where id = $1', [
        claims.organizacaoId,
      ]);
      if (org.rows[0]?.status !== 'ativa') {
        throw new ForbiddenException('Organização ainda não confirmou o e-mail — conclua o onboarding primeiro');
      }

      const { rows } = await this.tenantContext.query<{ id: string; codinome: string; status: string }>(
        `insert into pessoa_atendida (organizacao_id, codinome, vaga_id)
         values ($1, $2, $3)
         returning id, codinome, status`,
        [claims.organizacaoId, dto.codinome, dto.vagaId ?? null],
      );
      await this.tenantContext.commit();
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async atualizar(claims: TenantClaims, id: string, dto: AtualizarPessoaDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{ id: string; codinome: string; status: string }>(
        `update pessoa_atendida
            set codinome = coalesce($2, codinome),
                status = coalesce($3, status),
                vaga_id = coalesce($4, vaga_id)
          where id = $1
          returning id, codinome, status`,
        [id, dto.codinome ?? null, dto.status ?? null, dto.vagaId ?? null],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Pessoa não encontrada');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /**
   * Retorna os campos DECIFRADOS — só perfis com `@Roles` autorizados no
   * controller chegam aqui, e o RLS (#6) restringe a mesma coisa de novo no
   * banco, independentemente do que o guard já bloqueou.
   */
  async identificacao(claims: TenantClaims, pessoaId: string) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{
        nome_real: string;
        cpf: string | null;
        endereco: string | null;
        telefone: string | null;
        data_nascimento: string | null;
      }>(
        `select pgp_sym_decrypt(nome_real_cifrado, $2) as nome_real,
                pgp_sym_decrypt(cpf_cifrado, $2) as cpf,
                pgp_sym_decrypt(endereco_cifrado, $2) as endereco,
                pgp_sym_decrypt(telefone_cifrado, $2) as telefone,
                pgp_sym_decrypt(data_nascimento_cifrado, $2) as data_nascimento
           from pessoa_atendida_identificacao
          where pessoa_atendida_id = $1`,
        [pessoaId, chaveCifragem()],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Identificação não encontrada');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /** Upsert: cria a identificação na primeira chamada, atualiza campo a campo depois (campos omitidos preservam o valor cifrado existente). */
  async upsertIdentificacao(claims: TenantClaims, pessoaId: string, dto: UpsertIdentificacaoDto) {
    await this.tenantContext.begin(claims);
    try {
      const chave = chaveCifragem();

      // Confirma que a pessoa existe e pertence à própria organização (RLS
      // já filtraria de qualquer forma, mas assim devolvemos 404 limpo em vez
      // de deixar o INSERT esbarrar num erro de constraint/RLS não tratado
      // quando o id pertence a outra organização, ver #9).
      const pessoa = await this.tenantContext.query(`select 1 from pessoa_atendida where id = $1`, [pessoaId]);
      if (pessoa.rows.length === 0) {
        throw new NotFoundException('Pessoa não encontrada');
      }

      const existente = await this.tenantContext.query(
        `select 1 from pessoa_atendida_identificacao where pessoa_atendida_id = $1`,
        [pessoaId],
      );
      if (existente.rows.length === 0 && !dto.nomeReal) {
        throw new BadRequestException('nomeReal é obrigatório na primeira gravação da identificação');
      }

      const { rows } = await this.tenantContext.query<{ id: string }>(
        `insert into pessoa_atendida_identificacao
                (pessoa_atendida_id, organizacao_id, nome_real_cifrado, cpf_cifrado, endereco_cifrado, telefone_cifrado, data_nascimento_cifrado)
         values (
                -- coalesce($3, '') só evita violar NOT NULL na avaliação da
                -- lista de VALUES (o Postgres a checa mesmo quando o caminho
                -- real vai ser DO UPDATE, não INSERT) — quando há conflito, o
                -- valor de verdade vem do CASE do SET abaixo, nunca deste;
                -- quando não há conflito, já validamos acima que $3 existe.
                $1, $2,
                pgp_sym_encrypt(coalesce($3::text, ''), $8),
                case when $4::text is not null then pgp_sym_encrypt($4::text, $8) else null end,
                case when $5::text is not null then pgp_sym_encrypt($5::text, $8) else null end,
                case when $6::text is not null then pgp_sym_encrypt($6::text, $8) else null end,
                case when $7::text is not null then pgp_sym_encrypt($7::text, $8) else null end
         )
         on conflict (pessoa_atendida_id) do update set
                nome_real_cifrado = case when $3::text is not null then pgp_sym_encrypt($3::text, $8) else pessoa_atendida_identificacao.nome_real_cifrado end,
                cpf_cifrado = case when $4::text is not null then pgp_sym_encrypt($4::text, $8) else pessoa_atendida_identificacao.cpf_cifrado end,
                endereco_cifrado = case when $5::text is not null then pgp_sym_encrypt($5::text, $8) else pessoa_atendida_identificacao.endereco_cifrado end,
                telefone_cifrado = case when $6::text is not null then pgp_sym_encrypt($6::text, $8) else pessoa_atendida_identificacao.telefone_cifrado end,
                data_nascimento_cifrado = case when $7::text is not null then pgp_sym_encrypt($7::text, $8) else pessoa_atendida_identificacao.data_nascimento_cifrado end,
                atualizado_em = now()
         returning id`,
        [
          pessoaId,
          claims.organizacaoId,
          dto.nomeReal ?? null,
          dto.cpf ?? null,
          dto.endereco ?? null,
          dto.telefone ?? null,
          dto.dataNascimento ?? null,
          chave,
        ],
      );
      await this.tenantContext.commit();
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
