import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de integração de #7 contra um Postgres real (ver /db/README.md).
 * Banco: metanoia_backend_test, schema aplicado a partir de /db/migrations/.
 * Requer o servidor Postgres local rodando na porta indicada por PGPORT_TEST.
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
// O rate limit por IP tem seu próprio teste dedicado em rate-limit.e2e-spec.ts
// com um limite baixo de propósito; aqui elevamos o limite para que os vários
// casos deste arquivo (todos batendo do mesmo IP de teste) não colidam com
// ele — o que se testa aqui é o bloqueio de CONTA (por usuário), não o de IP.
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Autenticação (#7) — e2e contra Postgres real', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let orgBId: string;
  let coordAEmail = 'coord-e2e@org-a.local';
  let volAEmail = 'vol-e2e@org-a.local';
  let coordBEmail = 'coord-e2e@org-b.local';

  beforeAll(async () => {
    admin = new Client({ connectionString: ADMIN_URL });
    await admin.connect();

    const senhaHash = await argon2.hash(senhaValida);
    const tipoGenerico = await admin.query(`select id from tipo_organizacao where chave = 'generico'`);
    const tipoId = tipoGenerico.rows[0].id;

    const orgA = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org E2E A', 'org-e2e-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org E2E B', 'org-e2e-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgBId = orgB.rows[0].id;

    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values ($1, $2, $3, 'Coordenação A', 'coordenacao_administracao', true, $4)`,
      [orgAId, coordAEmail, senhaHash, mfaSecret],
    );
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel)
       values ($1, $2, $3, 'Voluntária A', 'voluntaria_plantao')`,
      [orgAId, volAEmail, senhaHash],
    );
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values ($1, $2, $3, 'Coordenação B', 'coordenacao_administracao', true, $4)`,
      [orgBId, coordBEmail, senhaHash, mfaSecret],
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  it('rejeita senha errada com mensagem genérica', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: coordAEmail, senha: 'senha-errada' });
    expect(res.status).toBe(401);
  });

  it('bloqueia a conta temporariamente após 5 tentativas falhas seguidas', async () => {
    // já gastamos 1 tentativa no teste anterior; mais 4 fecham o limite de 5
    for (let i = 0; i < 4; i++) {
      await request(app.getHttpServer()).post('/auth/login').send({ email: coordAEmail, senha: 'senha-errada' });
    }
    // a 6ª tentativa, mesmo com a senha CERTA, deve ser rejeitada por bloqueio
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: coordAEmail, senha: senhaValida, codigoMfa: authenticator.generate(mfaSecret) });
    expect(res.status).toBe(403);
  });

  it('exige MFA para coordenação e rejeita login sem código', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: coordBEmail, senha: senhaValida });
    expect(res.status).toBe(401);
  });

  it('autentica coordenação com senha + MFA corretos e emite tokens', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: coordBEmail, senha: senhaValida, codigoMfa: authenticator.generate(mfaSecret) });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
  });

  it('autentica voluntária sem exigir MFA (papel não-administrativo)', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: volAEmail, senha: senhaValida });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeDefined();
  });

  it('GET /auth/me para coordenação retorna todos os usuários da própria organização', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: coordBEmail, senha: senhaValida, codigoMfa: authenticator.generate(mfaSecret) });
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(res.status).toBe(200);
    // só a coordenação B foi criada na organização B — RLS provado ponta a ponta
    expect(res.body).toHaveLength(1);
    expect(res.body[0].email).toBe(coordBEmail);
  });

  it('GET /auth/me para voluntária vê só a própria conta, não as outras da mesma organização', async () => {
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: volAEmail, senha: senhaValida });
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].email).toBe(volAEmail);
  });

  it('refresh token rotaciona e o token antigo não pode ser reutilizado (replay)', async () => {
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: volAEmail, senha: senhaValida });
    const primeiroRefresh = login.body.refreshToken;

    const refreshUma = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: primeiroRefresh });
    expect(refreshUma.status).toBe(201);
    expect(refreshUma.body.accessToken).toBeDefined();

    const reuso = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: primeiroRefresh });
    expect(reuso.status).toBe(401);

    // reuso detectado revoga a família inteira — o token novo (da rotação) também deve estar morto agora
    const novoTambemMorto = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: refreshUma.body.refreshToken });
    expect(novoTambemMorto.status).toBe(401);
  });

  /**
   * Achado da revisão de controle de acesso (#28): refresh() reemitia o
   * access token com o papel gravado no refresh token desde o LOGIN, nunca
   * reconsultado depois — um rebaixamento de papel via PATCH /usuarios/:id
   * (#11) não tinha efeito nenhum sobre uma sessão já aberta por até 30 dias.
   */
  it('refresh reflete uma mudança de papel imediatamente, não só num novo login', async () => {
    const senhaHash = await argon2.hash(senhaValida);
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel)
       values ($1, 'papel-muda-e2e@org-a.local', $2, 'Papel Muda', 'equipe_tecnica')`,
      [orgAId, senhaHash],
    );
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'papel-muda-e2e@org-a.local', senha: senhaValida });
    expect(login.status).toBe(201);
    const refreshTokenAntigo = login.body.refreshToken;

    // simula o efeito de um PATCH /usuarios/:id rebaixando o perfil enquanto a sessão continua aberta
    await admin.query(`update usuario set papel = 'voluntaria_plantao' where email = 'papel-muda-e2e@org-a.local'`);

    const refresh = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: refreshTokenAntigo });
    expect(refresh.status).toBe(201);
    const payload = JSON.parse(Buffer.from(refresh.body.accessToken.split('.')[1], 'base64').toString('utf8'));
    expect(payload.papel).toBe('voluntaria_plantao');
  });

  it('refresh rejeita o token de uma conta desativada nesse meio-tempo, mesmo antes do token expirar', async () => {
    const senhaHash = await argon2.hash(senhaValida);
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel)
       values ($1, 'sera-desativada-e2e@org-a.local', $2, 'Será Desativada', 'equipe_tecnica')`,
      [orgAId, senhaHash],
    );
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'sera-desativada-e2e@org-a.local', senha: senhaValida });
    const refreshTokenAntigo = login.body.refreshToken;

    await admin.query(`update usuario set status = 'desativado' where email = 'sera-desativada-e2e@org-a.local'`);

    const refresh = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: refreshTokenAntigo });
    expect(refresh.status).toBe(401);
  });

  it('logout revoga o refresh token', async () => {
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: volAEmail, senha: senhaValida });
    const refreshToken = login.body.refreshToken;

    const logout = await request(app.getHttpServer()).post('/auth/logout').send({ refreshToken });
    expect(logout.status).toBe(201);

    const refreshDepoisDeLogout = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken });
    expect(refreshDepoisDeLogout.status).toBe(401);
  });
});
