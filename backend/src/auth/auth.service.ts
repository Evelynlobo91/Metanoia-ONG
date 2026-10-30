import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'crypto';
import { Pool } from 'pg';
import { AUTH_SERVICE_POOL } from '../database/database.tokens';
import { TenantContextService } from '../database/tenant-context.service';
import { gerarSegredoMfa, PAPEIS_COM_MFA_OBRIGATORIO, verificarCodigoMfa } from './mfa.util';

const MAX_TENTATIVAS_FALHAS = 5;
const BLOQUEIO_MINUTOS = 15;
const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL = '30d';
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Achado da revisão de controle de acesso (#28): antes, a ausência da
 * variável de ambiente caía silenciosamente num segredo padrão fixo no
 * código-fonte (público, portanto) — se algum ambiente (produção incluída)
 * subisse sem a variável configurada, qualquer pessoa poderia forjar um
 * token válido com qualquer papel/organização, inclusive `platform_admin`.
 * Falha rápido e alto em vez disso: nenhum ambiente, nem dev, roda sem um
 * segredo explícito (todos os specs de e2e já definem as duas variáveis).
 */
function segredoObrigatorio(nomeVariavel: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const segredo = process.env[nomeVariavel];
  if (!segredo) {
    throw new Error(`${nomeVariavel} não configurado — nunca use um segredo padrão para assinar tokens`);
  }
  return segredo;
}
function segredoAcesso(): string {
  return segredoObrigatorio('JWT_ACCESS_SECRET');
}
function segredoRefresh(): string {
  return segredoObrigatorio('JWT_REFRESH_SECRET');
}

interface UsuarioLinha {
  id: string;
  organizacao_id: string | null;
  senha_hash: string;
  papel: string;
  mfa_habilitado: boolean;
  mfa_secret: string | null;
  status: string;
  tentativas_login_falhas: number;
  bloqueado_ate: string | null;
}

export interface ParDeTokens {
  accessToken: string;
  refreshToken: string;
}

interface ClaimsRefresh {
  sub: string;
  org: string | null;
  papel: string;
  familia: string;
  jti: string;
}

type Claims = { usuarioId: string; organizacaoId: string | null; papel: string };

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_SERVICE_POOL) private readonly authPool: Pool,
    private readonly jwtService: JwtService,
  ) {}

  /**
   * `tenantContext` chega aqui ainda sem `.begin()` ter sido chamado — só
   * depois de validar a senha (e o MFA, quando exigido) sabemos a quem os
   * tokens pertencem, e é nesse momento que abrimos o contexto de tenant.
   */
  async login(
    email: string,
    senha: string,
    codigoMfa: string | undefined,
    tenantContext: TenantContextService,
    organizacaoSlug?: string,
  ): Promise<ParDeTokens> {
    const usuario = await this.buscarEValidarSenha(email, senha);
    if (organizacaoSlug !== undefined) {
      await this.garantirContaDaOrganizacao(usuario, organizacaoSlug);
    }

    if (PAPEIS_COM_MFA_OBRIGATORIO.has(usuario.papel)) {
      if (!usuario.mfa_habilitado || !usuario.mfa_secret) {
        throw new ForbiddenException(
          'MFA obrigatório para este perfil ainda não está configurado nesta conta — use /auth/mfa/iniciar-configuracao',
        );
      }
      if (!codigoMfa) {
        throw new UnauthorizedException('Código MFA obrigatório para este perfil');
      }
      if (!verificarCodigoMfa(usuario.mfa_secret, codigoMfa)) {
        await this.registrarTentativaFalha(usuario);
        throw new UnauthorizedException('Código MFA inválido');
      }
    }

    await this.authPool.query(
      `update usuario set tentativas_login_falhas = 0, bloqueado_ate = null where id = $1`,
      [usuario.id],
    );

    const claims: Claims = { usuarioId: usuario.id, organizacaoId: usuario.organizacao_id, papel: usuario.papel };
    await tenantContext.begin(claims);
    try {
      const par = await this.emitirParDeTokens(claims, randomUUID(), tenantContext);
      await tenantContext.commit();
      return par;
    } catch (erro) {
      await tenantContext.rollback();
      throw erro;
    }
  }

  /**
   * Bootstrap de MFA (#40): uma conta administrativa recém-criada pelo
   * onboarding self-service ainda não tem MFA habilitado, e login() recusa
   * autenticar perfis administrativos sem ele — sem este par de endpoints a
   * administradora ficaria trancada para fora da própria conta. Reautentica
   * com e-mail/senha em vez de usar um token de sessão (nenhum existe ainda
   * nesse ponto), gera um segredo TOTP novo e só o habilita de fato depois
   * de confirmar um código válido gerado a partir dele.
   */
  async iniciarConfiguracaoMfa(email: string, senha: string): Promise<{ segredo: string; otpauthUrl: string }> {
    const usuario = await this.buscarEValidarSenha(email, senha);
    if (usuario.mfa_habilitado) {
      throw new ForbiddenException('MFA já está configurado para esta conta — use o código atual para entrar');
    }
    const segredo = gerarSegredoMfa();
    await this.authPool.query('update usuario set mfa_secret = $2 where id = $1', [usuario.id, segredo]);
    const otpauthUrl = `otpauth://totp/Metanoia:${encodeURIComponent(email)}?secret=${segredo}&issuer=Metanoia`;
    return { segredo, otpauthUrl };
  }

  async confirmarConfiguracaoMfa(email: string, senha: string, codigo: string): Promise<{ ok: true }> {
    const usuario = await this.buscarEValidarSenha(email, senha);
    if (usuario.mfa_habilitado) {
      throw new ForbiddenException('MFA já está configurado para esta conta');
    }
    if (!usuario.mfa_secret) {
      throw new BadRequestException('Configuração de MFA ainda não foi iniciada — use /auth/mfa/iniciar-configuracao');
    }
    if (!verificarCodigoMfa(usuario.mfa_secret, codigo)) {
      throw new UnauthorizedException('Código MFA inválido');
    }
    await this.authPool.query('update usuario set mfa_habilitado = true where id = $1', [usuario.id]);
    return { ok: true };
  }

  /**
   * Login feito em `<slug>.metanoia.app` (#39/#40, ADR 0001 seção 2) só vale
   * para conta daquela organização. Roda depois da senha: a mensagem pode
   * ser específica sem ajudar enumeração, porque quem chega aqui já provou
   * conhecer e-mail e senha. Platform Admin (sem organização) nunca entra
   * por subdomínio de ONG.
   */
  private async garantirContaDaOrganizacao(usuario: UsuarioLinha, organizacaoSlug: string): Promise<void> {
    const { rows } = await this.authPool.query<{ id: string }>('select id from organizacao_publica_por_slug($1)', [
      organizacaoSlug,
    ]);
    if (!rows[0] || rows[0].id !== usuario.organizacao_id) {
      throw new UnauthorizedException('Esta conta não pertence a esta organização');
    }
  }

  /** Localiza por e-mail, checa status/bloqueio, verifica a senha — compartilhado entre login() e o bootstrap de MFA. Nunca distingue "não existe" de "senha errada" na mensagem (evita enumeração de contas). */
  private async buscarEValidarSenha(email: string, senha: string): Promise<UsuarioLinha> {
    const { rows } = await this.authPool.query<UsuarioLinha>(
      `select id, organizacao_id, senha_hash, papel, mfa_habilitado, mfa_secret, status,
              tentativas_login_falhas, bloqueado_ate
         from usuario
        where email = $1`,
      [email],
    );
    const usuario = rows[0];

    if (!usuario || usuario.status !== 'ativo') {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (usuario.bloqueado_ate && new Date(usuario.bloqueado_ate).getTime() > Date.now()) {
      throw new ForbiddenException(
        'Conta temporariamente bloqueada por tentativas de login inválidas. Tente novamente mais tarde.',
      );
    }

    const senhaValida = await argon2.verify(usuario.senha_hash, senha);
    if (!senhaValida) {
      await this.registrarTentativaFalha(usuario);
      throw new UnauthorizedException('Credenciais inválidas');
    }

    return usuario;
  }

  private async registrarTentativaFalha(usuario: UsuarioLinha): Promise<void> {
    const novasTentativas = usuario.tentativas_login_falhas + 1;
    const bloquear = novasTentativas >= MAX_TENTATIVAS_FALHAS;
    await this.authPool.query(
      `update usuario
          set tentativas_login_falhas = $2,
              bloqueado_ate = case when $3 then now() + interval '${BLOQUEIO_MINUTOS} minutes' else bloqueado_ate end
        where id = $1`,
      [usuario.id, novasTentativas, bloquear],
    );
  }

  /**
   * Achado da revisão de controle de acesso (#28): esta função reemitia o
   * access token com o `papel`/`organizacaoId` gravados no refresh token no
   * momento do LOGIN, nunca reconsultados depois — uma mudança de papel via
   * PATCH /usuarios/:id (#11), incluindo um rebaixamento de privilégio, não
   * tinha efeito nenhum sobre uma sessão já aberta por até 30 dias (o TTL do
   * refresh token), só num login novo. Reconsulta o estado atual da conta
   * aqui para que qualquer mudança de papel valha no próximo refresh (no
   * máximo os 15min de vida do access token anterior), não no próximo login.
   */
  async refresh(refreshToken: string, tenantContext: TenantContextService): Promise<ParDeTokens> {
    let claims: ClaimsRefresh;
    try {
      claims = this.jwtService.verify<ClaimsRefresh>(refreshToken, { secret: segredoRefresh() });
    } catch {
      throw new UnauthorizedException('Refresh token inválido ou expirado');
    }

    const { rows: linhasUsuario } = await this.authPool.query<{
      organizacao_id: string | null;
      papel: string;
      status: string;
    }>('select organizacao_id, papel, status from usuario where id = $1', [claims.sub]);
    const usuarioAtual = linhasUsuario[0];
    if (!usuarioAtual || usuarioAtual.status !== 'ativo') {
      throw new UnauthorizedException('Refresh token inválido ou expirado');
    }
    const claimsAtuais: Claims = {
      usuarioId: claims.sub,
      organizacaoId: usuarioAtual.organizacao_id,
      papel: usuarioAtual.papel,
    };

    await tenantContext.begin(claimsAtuais);
    try {
      const tokenHash = this.hashToken(refreshToken);
      const { rows } = await tenantContext.query<{
        id: string;
        familia_id: string;
        revogado_em: string | null;
        expira_em: string;
      }>(`select id, familia_id, revogado_em, expira_em from sessao_refresh_token where token_hash = $1`, [
        tokenHash,
      ]);
      const sessao = rows[0];

      if (!sessao) {
        throw new UnauthorizedException('Refresh token inválido ou expirado');
      }

      if (sessao.revogado_em) {
        // Reuso de um refresh token já rotacionado: sinal de possível roubo
        // de token. Revoga toda a família por precaução (ver #7).
        await tenantContext.query(
          `update sessao_refresh_token set revogado_em = now() where familia_id = $1 and revogado_em is null`,
          [sessao.familia_id],
        );
        await tenantContext.commit();
        throw new UnauthorizedException('Refresh token já utilizado — sessão revogada por segurança');
      }

      if (new Date(sessao.expira_em).getTime() <= Date.now()) {
        throw new UnauthorizedException('Refresh token inválido ou expirado');
      }

      await tenantContext.query(`update sessao_refresh_token set revogado_em = now() where id = $1`, [sessao.id]);

      const novoPar = await this.emitirParDeTokens(claimsAtuais, claims.familia, tenantContext);
      await tenantContext.commit();
      return novoPar;
    } catch (erro) {
      await tenantContext.rollback();
      throw erro;
    }
  }

  async logout(refreshToken: string, tenantContext: TenantContextService): Promise<void> {
    let claims: ClaimsRefresh;
    try {
      claims = this.jwtService.verify<ClaimsRefresh>(refreshToken, {
        secret: segredoRefresh(),
        ignoreExpiration: true,
      });
    } catch {
      return; // logout é idempotente — token ilegível não é erro para quem chama
    }

    await tenantContext.begin({ usuarioId: claims.sub, organizacaoId: claims.org, papel: claims.papel });
    try {
      const tokenHash = this.hashToken(refreshToken);
      await tenantContext.query(
        `update sessao_refresh_token set revogado_em = now() where token_hash = $1 and revogado_em is null`,
        [tokenHash],
      );
      await tenantContext.commit();
    } catch (erro) {
      await tenantContext.rollback();
      throw erro;
    }
  }

  /** Assume que `tenantContext.begin()` já foi chamado por quem invoca. */
  private async emitirParDeTokens(claims: Claims, familia: string, tenantContext: TenantContextService): Promise<ParDeTokens> {
    const jti = randomUUID();
    const payload = { sub: claims.usuarioId, org: claims.organizacaoId, papel: claims.papel, familia, jti };

    const accessToken = this.jwtService.sign(payload, { secret: segredoAcesso(), expiresIn: ACCESS_TOKEN_TTL });
    const refreshToken = this.jwtService.sign(payload, { secret: segredoRefresh(), expiresIn: REFRESH_TOKEN_TTL });

    await tenantContext.query(
      `insert into sessao_refresh_token (usuario_id, organizacao_id, token_hash, familia_id, expira_em)
       values ($1, $2, $3, $4, now() + interval '${REFRESH_TOKEN_TTL_MS} milliseconds')`,
      [claims.usuarioId, claims.organizacaoId, this.hashToken(refreshToken), familia],
    );

    return { accessToken, refreshToken };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  verificarAccessToken(token: string): Claims {
    try {
      const claims = this.jwtService.verify<{ sub: string; org: string | null; papel: string }>(token, {
        secret: segredoAcesso(),
      });
      return { usuarioId: claims.sub, organizacaoId: claims.org, papel: claims.papel };
    } catch {
      throw new UnauthorizedException('Token de acesso inválido ou expirado');
    }
  }
}
