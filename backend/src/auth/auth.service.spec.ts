import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { AuthService } from './auth.service';

/**
 * Testes unitários (#13) — sem Postgres real: `authPool`/`tenantContext` são
 * dublês de teste (jest.fn()), só o JwtService é real (com os segredos de
 * teste abaixo), para que sign()/verify() se comportem como em produção.
 * Os testes de integração contra Postgres real (auth.e2e-spec.ts) continuam
 * sendo a prova de ponta a ponta; estes cobrem os RAMOS de decisão do
 * serviço de forma rápida e isolada — em especial o achado de #28 (refresh
 * reconsultando papel/status atuais em vez de confiar no token antigo).
 */

process.env.JWT_ACCESS_SECRET = 'segredo-unitario-access';
process.env.JWT_REFRESH_SECRET = 'segredo-unitario-refresh';

const SENHA_CORRETA = 'Senha-Forte-Teste-123!';

function criarTenantContextFalso() {
  return {
    begin: jest.fn().mockResolvedValue(undefined),
    query: jest.fn(),
    commit: jest.fn().mockResolvedValue(undefined),
    rollback: jest.fn().mockResolvedValue(undefined),
  };
}

function decodificarPayload(token: string): any {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf8'));
}

describe('AuthService (#13) — unitário, com dublês de banco', () => {
  let authPool: { query: jest.Mock };
  let jwtService: JwtService;
  let service: AuthService;
  let senhaHashCorreta: string;

  beforeAll(async () => {
    senhaHashCorreta = await argon2.hash(SENHA_CORRETA);
  });

  beforeEach(() => {
    authPool = { query: jest.fn() };
    jwtService = new JwtService();
    service = new AuthService(authPool as any, jwtService);
  });

  function usuarioBase(overrides: Partial<Record<string, any>> = {}) {
    return {
      id: 'usuario-1',
      organizacao_id: 'org-1',
      senha_hash: senhaHashCorreta,
      papel: 'equipe_tecnica',
      mfa_habilitado: false,
      mfa_secret: null,
      status: 'ativo',
      tentativas_login_falhas: 0,
      bloqueado_ate: null,
      ...overrides,
    };
  }

  describe('login', () => {
    it('rejeita com mensagem genérica quando o e-mail não existe', async () => {
      authPool.query.mockResolvedValueOnce({ rows: [] });
      await expect(service.login('inexistente@x.local', SENHA_CORRETA, undefined, criarTenantContextFalso() as any)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejeita com a MESMA mensagem genérica quando a conta está desativada (não distingue de "não existe")', async () => {
      authPool.query.mockResolvedValueOnce({ rows: [usuarioBase({ status: 'desativado' })] });
      await expect(service.login('x@x.local', SENHA_CORRETA, undefined, criarTenantContextFalso() as any)).rejects.toThrow(
        'Credenciais inválidas',
      );
    });

    it('rejeita com 403 quando a conta está temporariamente bloqueada', async () => {
      const bloqueadoAte = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      authPool.query.mockResolvedValueOnce({ rows: [usuarioBase({ bloqueado_ate: bloqueadoAte })] });
      await expect(service.login('x@x.local', SENHA_CORRETA, undefined, criarTenantContextFalso() as any)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejeita senha errada e registra a tentativa falha', async () => {
      authPool.query.mockResolvedValueOnce({ rows: [usuarioBase()] }).mockResolvedValueOnce({ rows: [] });
      await expect(service.login('x@x.local', 'senha-errada', undefined, criarTenantContextFalso() as any)).rejects.toThrow(
        'Credenciais inválidas',
      );
      expect(authPool.query).toHaveBeenCalledTimes(2);
      expect(authPool.query.mock.calls[1][0]).toMatch(/tentativas_login_falhas/);
    });

    it('exige MFA configurado para papel administrativo — rejeita com Forbidden se ainda não configurado', async () => {
      authPool.query.mockResolvedValueOnce({
        rows: [usuarioBase({ papel: 'coordenacao_administracao', mfa_habilitado: false })],
      });
      await expect(service.login('x@x.local', SENHA_CORRETA, undefined, criarTenantContextFalso() as any)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('exige código MFA quando o perfil precisa e a conta já tem MFA habilitado', async () => {
      authPool.query.mockResolvedValueOnce({
        rows: [usuarioBase({ papel: 'coordenacao_administracao', mfa_habilitado: true, mfa_secret: 'SEGREDO' })],
      });
      await expect(service.login('x@x.local', SENHA_CORRETA, undefined, criarTenantContextFalso() as any)).rejects.toThrow(
        'Código MFA obrigatório para este perfil',
      );
    });

    it('rejeita código MFA incorreto e registra a tentativa falha', async () => {
      const mfaSecret = authenticator.generateSecret();
      authPool.query
        .mockResolvedValueOnce({ rows: [usuarioBase({ papel: 'coordenacao_administracao', mfa_habilitado: true, mfa_secret: mfaSecret })] })
        .mockResolvedValueOnce({ rows: [] });
      await expect(
        service.login('x@x.local', SENHA_CORRETA, '000000', criarTenantContextFalso() as any),
      ).rejects.toThrow('Código MFA inválido');
      expect(authPool.query.mock.calls[1][0]).toMatch(/tentativas_login_falhas/);
    });

    it('perfil sem MFA obrigatório (equipe técnica) autentica sem código e emite tokens com as claims corretas', async () => {
      authPool.query.mockResolvedValueOnce({ rows: [usuarioBase({ papel: 'equipe_tecnica' })] }).mockResolvedValueOnce({ rows: [] });
      const tenantContext = criarTenantContextFalso();
      tenantContext.query.mockResolvedValueOnce({ rows: [] }); // insert de sessao_refresh_token

      const par = await service.login('x@x.local', SENHA_CORRETA, undefined, tenantContext as any);

      expect(par.accessToken).toBeDefined();
      expect(par.refreshToken).toBeDefined();
      const payload = decodificarPayload(par.accessToken);
      expect(payload.sub).toBe('usuario-1');
      expect(payload.org).toBe('org-1');
      expect(payload.papel).toBe('equipe_tecnica');
      expect(tenantContext.commit).toHaveBeenCalled();
      expect(tenantContext.rollback).not.toHaveBeenCalled();
    });

    it('coordenação com MFA habilitado e código correto autentica e emite tokens', async () => {
      const mfaSecret = authenticator.generateSecret();
      authPool.query
        .mockResolvedValueOnce({ rows: [usuarioBase({ papel: 'coordenacao_administracao', mfa_habilitado: true, mfa_secret: mfaSecret })] })
        .mockResolvedValueOnce({ rows: [] });
      const tenantContext = criarTenantContextFalso();
      tenantContext.query.mockResolvedValueOnce({ rows: [] });

      const par = await service.login('x@x.local', SENHA_CORRETA, authenticator.generate(mfaSecret), tenantContext as any);
      expect(decodificarPayload(par.accessToken).papel).toBe('coordenacao_administracao');
    });
  });

  describe('refresh — achado #28: reconsulta papel/status atuais, nunca confia no token antigo', () => {
    function assinarRefreshToken(payload: { sub: string; org: string | null; papel: string; familia?: string }): string {
      return jwtService.sign(
        { sub: payload.sub, org: payload.org, papel: payload.papel, familia: payload.familia ?? 'familia-1', jti: 'jti-1' },
        { secret: 'segredo-unitario-refresh', expiresIn: '30d' },
      );
    }

    it('rejeita um token com assinatura inválida sem tocar no banco', async () => {
      await expect(service.refresh('token.invalido.aqui', criarTenantContextFalso() as any)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(authPool.query).not.toHaveBeenCalled();
    });

    it('rejeita quando a conta do token não existe mais', async () => {
      const token = assinarRefreshToken({ sub: 'usuario-1', org: 'org-1', papel: 'equipe_tecnica' });
      authPool.query.mockResolvedValueOnce({ rows: [] });
      await expect(service.refresh(token, criarTenantContextFalso() as any)).rejects.toThrow(UnauthorizedException);
    });

    it('rejeita quando a conta foi desativada depois que o token foi emitido', async () => {
      const token = assinarRefreshToken({ sub: 'usuario-1', org: 'org-1', papel: 'equipe_tecnica' });
      authPool.query.mockResolvedValueOnce({ rows: [{ organizacao_id: 'org-1', papel: 'equipe_tecnica', status: 'desativado' }] });
      await expect(service.refresh(token, criarTenantContextFalso() as any)).rejects.toThrow(UnauthorizedException);
    });

    it('emite o novo access token com o PAPEL ATUAL do banco, mesmo que o token antigo tenha um papel diferente (regressão #28)', async () => {
      // token assinado no login, quando a conta ainda era equipe_tecnica
      const token = assinarRefreshToken({ sub: 'usuario-1', org: 'org-1', papel: 'equipe_tecnica' });
      // a conta foi rebaixada para voluntaria_plantao depois (ex.: PATCH /usuarios/:id, #11)
      authPool.query.mockResolvedValueOnce({ rows: [{ organizacao_id: 'org-1', papel: 'voluntaria_plantao', status: 'ativo' }] });

      const tenantContext = criarTenantContextFalso();
      tenantContext.query
        .mockResolvedValueOnce({ rows: [{ id: 'sessao-1', familia_id: 'familia-1', revogado_em: null, expira_em: new Date(Date.now() + 1000 * 60 * 60).toISOString() }] }) // select da sessão
        .mockResolvedValueOnce({ rows: [] }) // update revogando a sessão antiga
        .mockResolvedValueOnce({ rows: [] }); // insert da nova sessao_refresh_token

      const novoPar = await service.refresh(token, tenantContext as any);

      expect(tenantContext.begin).toHaveBeenCalledWith({ usuarioId: 'usuario-1', organizacaoId: 'org-1', papel: 'voluntaria_plantao' });
      const payload = decodificarPayload(novoPar.accessToken);
      expect(payload.papel).toBe('voluntaria_plantao');
    });

    it('rejeita quando a sessão (refresh token) não é encontrada', async () => {
      const token = assinarRefreshToken({ sub: 'usuario-1', org: 'org-1', papel: 'equipe_tecnica' });
      authPool.query.mockResolvedValueOnce({ rows: [{ organizacao_id: 'org-1', papel: 'equipe_tecnica', status: 'ativo' }] });
      const tenantContext = criarTenantContextFalso();
      tenantContext.query.mockResolvedValueOnce({ rows: [] });

      await expect(service.refresh(token, tenantContext as any)).rejects.toThrow(UnauthorizedException);
      expect(tenantContext.rollback).toHaveBeenCalled();
    });

    it('detecta reuso de um refresh token já revogado e revoga a família inteira', async () => {
      const token = assinarRefreshToken({ sub: 'usuario-1', org: 'org-1', papel: 'equipe_tecnica' });
      authPool.query.mockResolvedValueOnce({ rows: [{ organizacao_id: 'org-1', papel: 'equipe_tecnica', status: 'ativo' }] });
      const tenantContext = criarTenantContextFalso();
      tenantContext.query
        .mockResolvedValueOnce({
          rows: [{ id: 'sessao-1', familia_id: 'familia-1', revogado_em: new Date().toISOString(), expira_em: new Date(Date.now() + 100000).toISOString() }],
        })
        .mockResolvedValueOnce({ rows: [] }); // revoga a família inteira

      await expect(service.refresh(token, tenantContext as any)).rejects.toThrow('sessão revogada por segurança');
      expect(tenantContext.query.mock.calls[1][0]).toMatch(/familia_id/);
      expect(tenantContext.commit).toHaveBeenCalled();
    });

    it('rejeita quando o refresh token já expirou', async () => {
      const token = assinarRefreshToken({ sub: 'usuario-1', org: 'org-1', papel: 'equipe_tecnica' });
      authPool.query.mockResolvedValueOnce({ rows: [{ organizacao_id: 'org-1', papel: 'equipe_tecnica', status: 'ativo' }] });
      const tenantContext = criarTenantContextFalso();
      tenantContext.query.mockResolvedValueOnce({
        rows: [{ id: 'sessao-1', familia_id: 'familia-1', revogado_em: null, expira_em: new Date(Date.now() - 1000).toISOString() }],
      });

      await expect(service.refresh(token, tenantContext as any)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('verificarAccessToken', () => {
    it('decodifica um access token válido em claims', () => {
      const token = jwtService.sign(
        { sub: 'u1', org: 'org-1', papel: 'coordenacao_administracao' },
        { secret: 'segredo-unitario-access', expiresIn: '15m' },
      );
      expect(service.verificarAccessToken(token)).toEqual({ usuarioId: 'u1', organizacaoId: 'org-1', papel: 'coordenacao_administracao' });
    });

    it('rejeita um token assinado com outro segredo', () => {
      const tokenForjado = jwtService.sign({ sub: 'u1', org: null, papel: 'platform_admin' }, { secret: 'segredo-errado', expiresIn: '15m' });
      expect(() => service.verificarAccessToken(tokenForjado)).toThrow(UnauthorizedException);
    });
  });
});
