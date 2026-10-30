import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * #39/#40: organização resolvida pelo subdomínio (ADR 0001, seção 2).
 * - GET /marca/:slug devolve só a marca pública, e só de organização ativa;
 * - login feito num subdomínio só aceita conta daquela organização.
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Subdomínio por organização (#39/#40)', () => {
  let app: INestApplication;
  let admin: Client;

  const senha = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();
  const sufixo = randomUUID().slice(0, 8);
  const slugA = `patas-${sufixo}`;
  const slugB = `lar-${sufixo}`;
  const slugPendente = `pendente-${sufixo}`;
  const emailVolA = `vol-sub-${sufixo}@org-a.local`;
  const emailCoordA = `coord-sub-${sufixo}@org-a.local`;
  const emailAdmin = `admin-sub-${sufixo}@plataforma.local`;
  let orgAId: string;

  const login = (corpo: Record<string, unknown>) => request(app.getHttpServer()).post('/auth/login').send(corpo);

  beforeAll(async () => {
    admin = new Client({ connectionString: ADMIN_URL });
    await admin.connect();
    const senhaHash = await argon2.hash(senha);
    const tipo = (await admin.query(`select id from tipo_organizacao where chave = 'protecao_animal'`)).rows[0].id;

    const criarOrg = async (nome: string, slug: string, status: string) =>
      (
        await admin.query(
          `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
           values ($1, $2, $3, $4, true) returning id`,
          [nome, slug, tipo, status],
        )
      ).rows[0].id as string;
    orgAId = await criarOrg('Patas Amigas', slugA, 'ativa');
    await criarOrg('Lar Sereno', slugB, 'ativa');
    await criarOrg('ONG Pendente', slugPendente, 'pendente');

    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel) values ($1, $2, $3, 'Voluntária A', 'voluntaria_plantao')`,
      [orgAId, emailVolA, senhaHash],
    );
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values ($1, $2, $3, 'Coordenação A', 'coordenacao_administracao', true, $4)`,
      [orgAId, emailCoordA, senhaHash, mfaSecret],
    );
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values (null, $1, $2, 'Admin da plataforma', 'platform_admin', true, $3)`,
      [emailAdmin, senhaHash, mfaSecret],
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  describe('GET /marca/:slug (público)', () => {
    it('devolve só a marca pública de uma organização ativa', async () => {
      const res = await request(app.getHttpServer()).get(`/marca/${slugA}`).expect(200);
      expect(res.body).toEqual({ id: orgAId, nome: 'Patas Amigas', slug: slugA, temLogo: false, temCapa: false });
    });

    it('organização pendente (e-mail não confirmado) não existe para o público', async () => {
      await request(app.getHttpServer()).get(`/marca/${slugPendente}`).expect(404);
    });

    it('slug inexistente e slug em formato inválido respondem 404', async () => {
      await request(app.getHttpServer()).get(`/marca/nao-existe-${sufixo}`).expect(404);
      await request(app.getHttpServer()).get('/marca/Slug_Invalido').expect(404);
    });
  });

  describe('login no subdomínio', () => {
    it('aceita conta da própria organização', async () => {
      const res = await login({ email: emailVolA, senha, organizacaoSlug: slugA }).expect(201);
      expect(res.body.accessToken).toBeDefined();
    });

    it('recusa conta de outra organização, mesmo com senha certa', async () => {
      const res = await login({ email: emailVolA, senha, organizacaoSlug: slugB }).expect(401);
      expect(res.body.message).toBe('Esta conta não pertence a esta organização');
    });

    it('recusa antes de pedir MFA: a coordenação de A não avança no subdomínio de B', async () => {
      const res = await login({ email: emailCoordA, senha, organizacaoSlug: slugB }).expect(401);
      expect(res.body.message).toBe('Esta conta não pertence a esta organização');
    });

    it('coordenação entra no próprio subdomínio com MFA', async () => {
      await login({ email: emailCoordA, senha, codigoMfa: authenticator.generate(mfaSecret), organizacaoSlug: slugA }).expect(201);
    });

    it('platform_admin não entra por subdomínio de ONG', async () => {
      const res = await login({ email: emailAdmin, senha, organizacaoSlug: slugA }).expect(401);
      expect(res.body.message).toBe('Esta conta não pertence a esta organização');
    });

    it('subdomínio de organização pendente ou inexistente recusa o login', async () => {
      await login({ email: emailVolA, senha, organizacaoSlug: slugPendente }).expect(401);
      await login({ email: emailVolA, senha, organizacaoSlug: `nao-existe-${sufixo}` }).expect(401);
    });

    it('senha errada continua com a mensagem genérica, sem revelar a organização', async () => {
      const res = await login({ email: emailVolA, senha: 'errada', organizacaoSlug: slugB }).expect(401);
      expect(res.body.message).toBe('Credenciais inválidas');
    });

    it('slug em formato inválido é rejeitado na validação', async () => {
      await login({ email: emailVolA, senha, organizacaoSlug: 'Nao Vale' }).expect(400);
    });

    it('domínio principal (sem slug) continua funcionando', async () => {
      await login({ email: emailVolA, senha }).expect(201);
    });
  });
});
