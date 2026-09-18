import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes, createHash } from 'crypto';
import { Pool } from 'pg';
import { validarSenhaForte } from '../auth/password.util';
import { ONBOARDING_POOL, RUNTIME_POOL } from '../database/database.tokens';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { CriarOrganizacaoDto } from './dto/criar-organizacao.dto';
import { VerificarEmailDto } from './dto/verificar-email.dto';
import { gerarSlug, SLUGS_RESERVADOS } from './slug.util';

const TOKEN_CONFIRMACAO_TTL_HORAS = 24;

@Injectable()
export class OnboardingService {
  constructor(
    @Inject(ONBOARDING_POOL) private readonly onboardingPool: Pool,
    @Inject(RUNTIME_POOL) private readonly runtimePool: Pool,
    private readonly tenantContext: TenantContextService,
  ) {}

  async listarTiposOrganizacao() {
    const { rows } = await this.runtimePool.query(
      'select id, chave, nome_exibicao, descricao from tipo_organizacao order by nome_exibicao',
    );
    return rows;
  }

  async listarTermosPadrao(tipoOrganizacaoId: string) {
    const { rows } = await this.runtimePool.query(
      'select chave_termo, valor_padrao from tipo_organizacao_termo_padrao where tipo_organizacao_id = $1 order by chave_termo',
      [tipoOrganizacaoId],
    );
    return rows;
  }

  async criarOrganizacao(dto: CriarOrganizacaoDto) {
    const errosSenha = validarSenhaForte(dto.senha);
    if (errosSenha.length > 0) {
      throw new BadRequestException(errosSenha);
    }

    const slug = dto.slug ?? gerarSlug(dto.nome);
    if (!slug) {
      throw new BadRequestException('Não foi possível derivar um slug válido do nome informado');
    }
    if (SLUGS_RESERVADOS.has(slug)) {
      throw new BadRequestException('Esse slug é reservado, escolha outro');
    }

    const senhaHash = await argon2.hash(dto.senha);
    const tokenConfirmacao = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(tokenConfirmacao);

    let organizacaoId: string;

    const client = await this.onboardingPool.connect();
    try {
      await client.query('BEGIN');

      try {
        const org = await client.query<{ id: string }>(
          `insert into organizacao
                  (nome, slug, tipo_organizacao_id, status, email_confirmacao_token_hash, email_confirmacao_expira_em)
           values ($1, $2, $3, 'pendente', $4, now() + interval '${TOKEN_CONFIRMACAO_TTL_HORAS} hours')
           returning id`,
          [dto.nome, slug, dto.tipoOrganizacaoId, tokenHash],
        );
        organizacaoId = org.rows[0].id;
      } catch (erro: any) {
        if (erro.code === '23505' && erro.constraint === 'organizacao_slug_key') {
          throw new BadRequestException('Esse slug já está em uso, escolha outro');
        }
        if (erro.code === '23514' && erro.constraint === 'chk_slug_nao_reservado') {
          throw new BadRequestException('Esse slug é reservado, escolha outro');
        }
        throw erro;
      }

      try {
        await client.query(
          `insert into usuario (organizacao_id, email, senha_hash, nome, papel)
           values ($1, $2, $3, $4, 'coordenacao_administracao')`,
          [organizacaoId, dto.email, senhaHash, `${dto.nome} (Administração)`],
        );
      } catch (erro: any) {
        if (erro.code === '23505' && erro.constraint === 'usuario_email_key') {
          throw new BadRequestException('Já existe uma conta com esse e-mail');
        }
        throw erro;
      }

      await client.query('COMMIT');
    } catch (erro) {
      await client.query('ROLLBACK');
      throw erro;
    } finally {
      client.release();
    }

    // TODO(#40 — envio de e-mail real): por ora o token de confirmação volta
    // na própria resposta em vez de ser enviado por e-mail, já que não há
    // provedor de e-mail integrado ainda. ISSO NÃO PODE IR PARA PRODUÇÃO
    // assim — qualquer pessoa que veja a resposta consegue confirmar a
    // organização de outra. Ver nota de segurança na issue #40.
    return { organizacaoId, slug, tokenConfirmacaoDev: tokenConfirmacao };
  }

  /**
   * Roda via função SECURITY DEFINER (ver migration 0009) em vez de um
   * UPDATE direto: app_onboarding não pode ganhar visibilidade sobre uma
   * organização depois que ela vira 'ativa' (invariante de menor privilégio
   * testado desde #40/0007), mas o Postgres exige que a linha resultante de
   * um UPDATE satisfaça alguma policy de SELECT do executor — a função
   * bypassa RLS de propósito, estreitamente, só para esta transição.
   */
  async verificarEmail(dto: VerificarEmailDto) {
    const tokenHash = this.hashToken(dto.token);
    const { rows } = await this.onboardingPool.query<{ id: string; slug: string }>(
      `select id, slug from ativar_organizacao_onboarding($1)`,
      [tokenHash],
    );
    if (rows.length === 0) {
      throw new BadRequestException('Token de confirmação inválido ou expirado');
    }
    return rows[0];
  }

  /**
   * Dicionário EFETIVO (#39): para cada termo do catálogo do tipo da própria
   * organização, o override em `organizacao_termo` quando existe, senão o
   * `valor_padrao` do tipo — nunca as duas colunas separadas, quem consome
   * (frontend) não deveria precisar saber a diferença entre "padrão" e
   * "customizado". Lido por qualquer perfil da organização (a terminologia
   * aparece na interface de todo mundo, não só de quem edita).
   */
  async obterTermosEfetivos(claims: TenantClaims, organizacaoIdDaRota: string): Promise<Record<string, string>> {
    this.garantirMesmaOrganizacao(claims, organizacaoIdDaRota);

    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{ chave_termo: string; valor: string }>(
        `select p.chave_termo, coalesce(o.valor, p.valor_padrao) as valor
           from tipo_organizacao_termo_padrao p
           join organizacao org on org.tipo_organizacao_id = p.tipo_organizacao_id
           left join organizacao_termo o on o.organizacao_id = org.id and o.chave_termo = p.chave_termo
          where org.id = $1
          order by p.chave_termo`,
        [claims.organizacaoId],
      );
      await this.tenantContext.commit();
      return Object.fromEntries(rows.map((linha) => [linha.chave_termo, linha.valor]));
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async upsertTermos(claims: TenantClaims, organizacaoIdDaRota: string, termos: Record<string, string>) {
    this.garantirMesmaOrganizacao(claims, organizacaoIdDaRota);

    await this.tenantContext.begin(claims);
    try {
      for (const [chave, valor] of Object.entries(termos)) {
        await this.tenantContext.query(
          `insert into organizacao_termo (organizacao_id, chave_termo, valor)
           values ($1, $2, $3)
           on conflict (organizacao_id, chave_termo) do update set valor = excluded.valor`,
          [claims.organizacaoId, chave, valor],
        );
      }
      await this.tenantContext.commit();
      return { ok: true };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async concluirOnboarding(claims: TenantClaims, organizacaoIdDaRota: string) {
    this.garantirMesmaOrganizacao(claims, organizacaoIdDaRota);

    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{ id: string; onboarding_concluido: boolean }>(
        `update organizacao set onboarding_concluido = true, onboarding_etapa = 4
          where id = $1
          returning id, onboarding_concluido`,
        [claims.organizacaoId],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Organização não encontrada');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /** O organizacao_id de verdade vem sempre do token (claims), nunca da URL — isto só garante que a URL não está mentindo, para dar um erro claro em vez de silenciosamente ignorar. */
  private garantirMesmaOrganizacao(claims: TenantClaims, organizacaoIdDaRota: string): void {
    if (claims.organizacaoId !== organizacaoIdDaRota) {
      throw new ForbiddenException('organizacao_id da rota não corresponde à sessão autenticada');
    }
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
