import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { RUNTIME_POOL } from '../database/database.tokens';
import { FORMATO_SLUG } from '../onboarding/slug.util';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { AtualizarOrganizacaoDto } from './dto/atualizar-organizacao.dto';
import { reprocessarImagem } from './imagem.util';

type CampoImagem = 'logo' | 'capa';

// Largura máxima após reprocessamento (#38) — logo tende a aparecer pequena
// (cabeçalho/menu), capa é um banner maior; nenhuma das duas precisa de mais
// resolução que isso para uso na própria interface.
const LARGURA_MAXIMA: Record<CampoImagem, number> = { logo: 512, capa: 1920 };

@Injectable()
export class ConfiguracoesService {
  constructor(
    @Inject(RUNTIME_POOL) private readonly runtimePool: Pool,
    private readonly tenantContext: TenantContextService,
  ) {}

  /**
   * Autenticado, escopado à própria organização pela mesma RLS de sempre
   * (organizacao_leitura, 0007) — satisfaz "uma organização não consegue ler
   * a configuração institucional de outra" (critério de aceite de #38) para
   * o caso de uso de tela de configurações. Só booleans para logo/capa, não
   * os bytes — quem precisa dos bytes usa GET /organizacoes/:id/logo|capa
   * (rota pública, ver comentário no controller).
   */
  async obterConfiguracao(claims: TenantClaims, organizacaoIdDaRota: string) {
    this.garantirMesmaOrganizacao(claims, organizacaoIdDaRota);

    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{
        id: string;
        nome: string;
        logo_tipo_mime: string | null;
        capa_tipo_mime: string | null;
      }>('select id, nome, logo_tipo_mime, capa_tipo_mime from organizacao where id = $1', [claims.organizacaoId]);
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Organização não encontrada');
      }
      const linha = rows[0];
      return {
        id: linha.id,
        nome: linha.nome,
        logoDisponivel: linha.logo_tipo_mime !== null,
        capaDisponivel: linha.capa_tipo_mime !== null,
      };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async atualizarNome(claims: TenantClaims, organizacaoIdDaRota: string, dto: AtualizarOrganizacaoDto) {
    this.garantirMesmaOrganizacao(claims, organizacaoIdDaRota);

    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{ id: string; nome: string }>(
        `update organizacao set nome = $2 where id = $1 returning id, nome`,
        [claims.organizacaoId, dto.nome],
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

  async atualizarImagem(claims: TenantClaims, organizacaoIdDaRota: string, campo: CampoImagem, arquivo: Buffer) {
    this.garantirMesmaOrganizacao(claims, organizacaoIdDaRota);
    const { dados, tipoMime } = await reprocessarImagem(arquivo, LARGURA_MAXIMA[campo]);

    await this.tenantContext.begin(claims);
    try {
      const colunaDados = campo === 'logo' ? 'logo_dados' : 'capa_dados';
      const colunaTipo = campo === 'logo' ? 'logo_tipo_mime' : 'capa_tipo_mime';
      const { rows } = await this.tenantContext.query<{ id: string }>(
        `update organizacao set ${colunaDados} = $2, ${colunaTipo} = $3 where id = $1 returning id`,
        [claims.organizacaoId, dados, tipoMime],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Organização não encontrada');
      }
      return { ok: true as const };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async removerImagem(claims: TenantClaims, organizacaoIdDaRota: string, campo: CampoImagem) {
    this.garantirMesmaOrganizacao(claims, organizacaoIdDaRota);

    await this.tenantContext.begin(claims);
    try {
      const colunaDados = campo === 'logo' ? 'logo_dados' : 'capa_dados';
      const colunaTipo = campo === 'logo' ? 'logo_tipo_mime' : 'capa_tipo_mime';
      const { rows } = await this.tenantContext.query<{ id: string }>(
        `update organizacao set ${colunaDados} = null, ${colunaTipo} = null where id = $1 returning id`,
        [claims.organizacaoId],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Organização não encontrada');
      }
      return { ok: true as const };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /**
   * Rota pública (sem autenticação — precisa funcionar antes do login, ver
   * #39). `organizacao_marca_publica` (migration 0011) é uma função SECURITY
   * DEFINER estreita: nunca devolve a linha inteira de `organizacao` (nada de
   * email_confirmacao_token_hash ou qualquer outra coluna), só as 5 colunas
   * de marca, e só para organização `ativa`.
   */
  async obterImagemPublica(organizacaoId: string, campo: CampoImagem): Promise<{ dados: Buffer; tipoMime: string }> {
    const { rows } = await this.runtimePool.query<{
      logo_dados: Buffer | null;
      logo_tipo_mime: string | null;
      capa_dados: Buffer | null;
      capa_tipo_mime: string | null;
    }>('select logo_dados, logo_tipo_mime, capa_dados, capa_tipo_mime from organizacao_marca_publica($1)', [
      organizacaoId,
    ]);
    const linha = rows[0];
    const dados = campo === 'logo' ? linha?.logo_dados : linha?.capa_dados;
    const tipoMime = campo === 'logo' ? linha?.logo_tipo_mime : linha?.capa_tipo_mime;
    if (!linha || !dados || !tipoMime) {
      throw new NotFoundException('Imagem não encontrada');
    }
    return { dados, tipoMime };
  }

  /**
   * Rota pública (#39/#40): marca da ONG a partir do slug do subdomínio.
   * `organizacao_publica_por_slug` (0016) só devolve organização `ativa` e
   * só estas colunas. Slug em formato inválido nem chega ao banco: responde
   * 404 como um slug inexistente.
   */
  async obterMarcaPorSlug(slug: string): Promise<{ id: string; nome: string; slug: string; temLogo: boolean; temCapa: boolean }> {
    if (!FORMATO_SLUG.test(slug)) {
      throw new NotFoundException('Organização não encontrada');
    }
    const { rows } = await this.runtimePool.query<{ id: string; nome: string; tem_logo: boolean; tem_capa: boolean }>(
      'select id, nome, tem_logo, tem_capa from organizacao_publica_por_slug($1)',
      [slug],
    );
    const linha = rows[0];
    if (!linha) {
      throw new NotFoundException('Organização não encontrada');
    }
    return { id: linha.id, nome: linha.nome, slug, temLogo: linha.tem_logo, temCapa: linha.tem_capa };
  }

  /** O organizacao_id de verdade vem sempre do token (claims), nunca da URL — mesma checagem de OnboardingService. */
  private garantirMesmaOrganizacao(claims: TenantClaims, organizacaoIdDaRota: string): void {
    if (claims.organizacaoId !== organizacaoIdDaRota) {
      throw new ForbiddenException('organizacao_id da rota não corresponde à sessão autenticada');
    }
  }
}
