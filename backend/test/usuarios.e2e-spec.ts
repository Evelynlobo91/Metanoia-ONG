import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de #11 (cadastro de voluntárias e atribuição de níveis de acesso):
 * CRUD restrito a Coordenação/Administração, atribuição de perfil obrigatória
 * no cadastro, e desativação revogando acesso imediatamente (sessão incluída,
 * não só o campo status).
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Usuários/voluntárias (#11)', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const senhaNovaVoluntaria = 'Outra-Senha-Forte-456!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let tokenCoordA: string;
  let tokenEquipeA: string;
  let tokenVolA: string;
  let tokenCoordB: string;

  async function login(email: string, senha: string, comMfa: boolean): Promise<{ accessToken: string; refreshToken: string }> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, senha, ...(comMfa ? { codigoMfa: authenticator.generate(mfaSecret) } : {}) });
    if (res.status !== 201) throw new Error(`login falhou para ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: ADMIN_URL });
    await admin.connect();

    const senhaHash = await argon2.hash(senhaValida);
    const tipoGenerico = await admin.query(`select id from tipo_organizacao where chave = 'generico'`);
    const tipoId = tipoGenerico.rows[0].id;

    const orgA = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Usuarios A', 'org-usuarios-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Usuarios B', 'org-usuarios-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    const orgBId = orgB.rows[0].id;

    const papeisOrgA: Array<[string, string, boolean]> = [
      ['coord-usuarios@org-a.local', 'coordenacao_administracao', true],
      ['equipe-usuarios@org-a.local', 'equipe_tecnica', false],
      ['vol-usuarios@org-a.local', 'voluntaria_plantao', false],
    ];
    for (const [email, papel, mfa] of papeisOrgA) {
      await admin.query(
        `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [orgAId, email, senhaHash, email, papel, mfa, mfa ? mfaSecret : null],
      );
    }
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values ($1, 'coord-usuarios@org-b.local', $2, 'Coord B', 'coordenacao_administracao', true, $3)`,
      [orgBId, senhaHash, mfaSecret],
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    // Os demais specs de e2e não registram o ValidationPipe global (só
    // main.ts o faz), então nunca exercitam validação de DTO de verdade —
    // aqui registramos porque o teste de papel inválido abaixo depende
    // exatamente disso (sem o pipe, o valor chegaria cru no banco e
    // estouraria a constraint com um 500, não o 400 que a API real devolve).
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    tokenCoordA = (await login('coord-usuarios@org-a.local', senhaValida, true)).accessToken;
    tokenEquipeA = (await login('equipe-usuarios@org-a.local', senhaValida, false)).accessToken;
    tokenVolA = (await login('vol-usuarios@org-a.local', senhaValida, false)).accessToken;
    tokenCoordB = (await login('coord-usuarios@org-b.local', senhaValida, true)).accessToken;
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  let novaVoluntariaId: string;

  it('equipe técnica não consegue cadastrar voluntária (só Coordenação)', async () => {
    const res = await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${tokenEquipeA}`)
      .send({ nome: 'Indevida', email: 'indevida@org-a.local', senha: senhaNovaVoluntaria, papel: 'voluntaria_plantao' });
    expect(res.status).toBe(403);
  });

  it('voluntária não tem acesso à listagem de contas', async () => {
    const res = await request(app.getHttpServer()).get('/usuarios').set('Authorization', `Bearer ${tokenVolA}`);
    expect(res.status).toBe(403);
  });

  it('coordenação não cadastra conta com senha fraca', async () => {
    const res = await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ nome: 'Nova Voluntária', email: 'nova.vol@org-a.local', senha: '123', papel: 'voluntaria_plantao' });
    expect(res.status).toBe(400);
  });

  it('coordenação não cadastra conta com papel platform_admin', async () => {
    const res = await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ nome: 'Tentativa', email: 'tentativa@org-a.local', senha: senhaNovaVoluntaria, papel: 'platform_admin' });
    expect(res.status).toBe(400);
  });

  it('coordenação cadastra uma nova voluntária com perfil obrigatório', async () => {
    const res = await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ nome: 'Nova Voluntária', email: 'nova.vol@org-a.local', senha: senhaNovaVoluntaria, papel: 'voluntaria_plantao' });
    expect(res.status).toBe(201);
    expect(res.body.papel).toBe('voluntaria_plantao');
    expect(res.body.status).toBe('ativo');
    expect(res.body.senha_hash).toBeUndefined();
    novaVoluntariaId = res.body.id;
  });

  it('não cadastra duas contas com o mesmo e-mail', async () => {
    const res = await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ nome: 'Duplicada', email: 'nova.vol@org-a.local', senha: senhaNovaVoluntaria, papel: 'voluntaria_plantao' });
    expect(res.status).toBe(400);
  });

  it('a nova voluntária consegue logar com a senha definida no cadastro', async () => {
    const par = await login('nova.vol@org-a.local', senhaNovaVoluntaria, false);
    expect(par.accessToken).toBeTruthy();
  });

  it('coordenação lista as contas da própria organização, incluindo a recém-criada', async () => {
    const res = await request(app.getHttpServer()).get('/usuarios').set('Authorization', `Bearer ${tokenCoordA}`);
    expect(res.status).toBe(200);
    expect(res.body.map((u: any) => u.email)).toContain('nova.vol@org-a.local');
  });

  it('coordenação de outra organização não vê nem edita a conta da organização A', async () => {
    const listagem = await request(app.getHttpServer()).get('/usuarios').set('Authorization', `Bearer ${tokenCoordB}`);
    expect(listagem.body.map((u: any) => u.email)).not.toContain('nova.vol@org-a.local');

    const edicao = await request(app.getHttpServer())
      .patch(`/usuarios/${novaVoluntariaId}`)
      .set('Authorization', `Bearer ${tokenCoordB}`)
      .send({ nome: 'Invasão' });
    expect(edicao.status).toBe(404);
  });

  it('equipe técnica não consegue editar (PATCH) conta de outra pessoa — endpoint restrito a Coordenação (#13)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/usuarios/${novaVoluntariaId}`)
      .set('Authorization', `Bearer ${tokenEquipeA}`)
      .send({ nome: 'Tentativa indevida' });
    expect(res.status).toBe(403);
  });

  it('equipe técnica não consegue desativar conta — endpoint restrito a Coordenação (#13)', async () => {
    const res = await request(app.getHttpServer())
      .post(`/usuarios/${novaVoluntariaId}/desativar`)
      .set('Authorization', `Bearer ${tokenEquipeA}`);
    expect(res.status).toBe(403);
  });

  it('coordenação edita o perfil de acesso da voluntária', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/usuarios/${novaVoluntariaId}`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ papel: 'equipe_tecnica' });
    expect(res.status).toBe(200);
    expect(res.body.papel).toBe('equipe_tecnica');
  });

  describe('desativação revoga acesso imediatamente', () => {
    let refreshTokenAntesDaDesativacao: string;

    it('a voluntária loga e guarda um refresh token válido', async () => {
      const par = await login('nova.vol@org-a.local', senhaNovaVoluntaria, false);
      refreshTokenAntesDaDesativacao = par.refreshToken;
      expect(refreshTokenAntesDaDesativacao).toBeTruthy();
    });

    it('coordenação desativa a conta', async () => {
      const res = await request(app.getHttpServer())
        .post(`/usuarios/${novaVoluntariaId}/desativar`)
        .set('Authorization', `Bearer ${tokenCoordA}`);
      expect(res.status).toBe(201);
      expect(res.body.status).toBe('desativado');
    });

    it('a conta desativada não consegue mais logar', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'nova.vol@org-a.local', senha: senhaNovaVoluntaria });
      expect(res.status).toBe(401);
    });

    it('o refresh token emitido ANTES da desativação deixa de funcionar (sessão revogada, não só o status)', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: refreshTokenAntesDaDesativacao });
      expect(res.status).toBe(401);
    });

    it('desativar de novo a mesma conta não encontra nada para desativar', async () => {
      const res = await request(app.getHttpServer())
        .post(`/usuarios/${novaVoluntariaId}/desativar`)
        .set('Authorization', `Bearer ${tokenCoordA}`);
      expect(res.status).toBe(404);
    });
  });
});
