import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de #10 (controle de vagas/leitos): mapa de disponibilidade,
 * vínculo com pessoa atendida sem expor identificação, isolamento entre
 * organizações.
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Vagas/leitos (#10)', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let orgBId: string;
  let pessoaAId: string;
  let tokenCoordA: string;
  let tokenEquipeA: string;
  let tokenVolA: string;
  let tokenFinA: string;
  let tokenCoordB: string;

  async function login(email: string, comMfa: boolean): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, senha: senhaValida, ...(comMfa ? { codigoMfa: authenticator.generate(mfaSecret) } : {}) });
    if (res.status !== 201) throw new Error(`login falhou para ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.accessToken;
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: ADMIN_URL });
    await admin.connect();

    const senhaHash = await argon2.hash(senhaValida);
    const tipoGenerico = await admin.query(`select id from tipo_organizacao where chave = 'generico'`);
    const tipoId = tipoGenerico.rows[0].id;

    const orgA = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Vagas A', 'org-vagas-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Vagas B', 'org-vagas-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgBId = orgB.rows[0].id;

    const papeisOrgA: Array<[string, string, boolean]> = [
      ['coord-vagas@org-a.local', 'coordenacao_administracao', true],
      ['equipe-vagas@org-a.local', 'equipe_tecnica', false],
      ['vol-vagas@org-a.local', 'voluntaria_plantao', false],
      ['fin-vagas@org-a.local', 'financeiro_doacoes', false],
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
       values ($1, 'coord-vagas@org-b.local', $2, 'Coord B', 'coordenacao_administracao', true, $3)`,
      [orgBId, senhaHash, mfaSecret],
    );

    const pessoaA = await admin.query(
      `insert into pessoa_atendida (organizacao_id, codinome) values ($1, 'Codinome Vagas A') returning id`,
      [orgAId],
    );
    pessoaAId = pessoaA.rows[0].id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    tokenCoordA = await login('coord-vagas@org-a.local', true);
    tokenEquipeA = await login('equipe-vagas@org-a.local', false);
    tokenVolA = await login('vol-vagas@org-a.local', false);
    tokenFinA = await login('fin-vagas@org-a.local', false);
    tokenCoordB = await login('coord-vagas@org-b.local', true);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  let vagaId: string;

  it('coordenação cria uma vaga', async () => {
    const res = await request(app.getHttpServer())
      .post('/vagas')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ identificador: 'Leito 1' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('disponivel');
    vagaId = res.body.id;
  });

  it('equipe técnica não consegue criar vaga (só Coordenação)', async () => {
    const res = await request(app.getHttpServer())
      .post('/vagas')
      .set('Authorization', `Bearer ${tokenEquipeA}`)
      .send({ identificador: 'Leito indevido' });
    expect(res.status).toBe(403);
  });

  it('financeiro não tem acesso ao módulo de vagas', async () => {
    const res = await request(app.getHttpServer()).get('/vagas').set('Authorization', `Bearer ${tokenFinA}`);
    expect(res.status).toBe(403);
  });

  it('voluntária vê o mapa de vagas, mas a resposta nunca inclui o ocupante (nem codinome)', async () => {
    const res = await request(app.getHttpServer()).get('/vagas').set('Authorization', `Bearer ${tokenVolA}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(Object.keys(res.body[0])).toEqual(['id', 'identificador', 'status']);
  });

  it('coordenação vê o mapa com status disponível antes de ocupar', async () => {
    const res = await request(app.getHttpServer()).get('/vagas').set('Authorization', `Bearer ${tokenCoordA}`);
    expect(res.status).toBe(200);
    expect(res.body[0].status).toBe('disponivel');
    expect(res.body[0].ocupante).toBeNull();
  });

  it('voluntária não consegue ocupar uma vaga', async () => {
    const res = await request(app.getHttpServer())
      .post(`/vagas/${vagaId}/ocupar`)
      .set('Authorization', `Bearer ${tokenVolA}`)
      .send({ pessoaId: pessoaAId });
    expect(res.status).toBe(403);
  });

  it('equipe técnica ocupa a vaga com uma pessoa', async () => {
    const res = await request(app.getHttpServer())
      .post(`/vagas/${vagaId}/ocupar`)
      .set('Authorization', `Bearer ${tokenEquipeA}`)
      .send({ pessoaId: pessoaAId });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('ocupada');
  });

  it('coordenação vê a vaga ocupada com o codinome de quem ocupa (nunca o nome real)', async () => {
    const res = await request(app.getHttpServer()).get('/vagas').set('Authorization', `Bearer ${tokenCoordA}`);
    expect(res.body[0].status).toBe('ocupada');
    expect(res.body[0].ocupante).toEqual({ id: pessoaAId, codinome: 'Codinome Vagas A' });
  });

  it('voluntária continua vendo só o status (ocupada), sem ocupante, mesmo depois de ocupada', async () => {
    const res = await request(app.getHttpServer()).get('/vagas').set('Authorization', `Bearer ${tokenVolA}`);
    expect(res.body[0].status).toBe('ocupada');
    expect(Object.keys(res.body[0])).toEqual(['id', 'identificador', 'status']);
  });

  it('não é possível ocupar uma vaga já ocupada', async () => {
    const res = await request(app.getHttpServer())
      .post(`/vagas/${vagaId}/ocupar`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ pessoaId: pessoaAId });
    expect(res.status).toBe(409);
  });

  it('voluntária não consegue liberar vaga — endpoint restrito a Coordenação/Equipe técnica (#13)', async () => {
    const res = await request(app.getHttpServer())
      .post(`/vagas/${vagaId}/liberar`)
      .set('Authorization', `Bearer ${tokenVolA}`);
    expect(res.status).toBe(403);
  });

  it('coordenação de outra organização não vê nem consegue ocupar/liberar a vaga da organização A', async () => {
    const listagem = await request(app.getHttpServer()).get('/vagas').set('Authorization', `Bearer ${tokenCoordB}`);
    expect(listagem.status).toBe(200);
    expect(listagem.body).toHaveLength(0);

    const liberar = await request(app.getHttpServer())
      .post(`/vagas/${vagaId}/liberar`)
      .set('Authorization', `Bearer ${tokenCoordB}`);
    expect(liberar.status).toBe(404);
  });

  it('equipe técnica libera a vaga, que volta a disponível e sem ocupante', async () => {
    const res = await request(app.getHttpServer())
      .post(`/vagas/${vagaId}/liberar`)
      .set('Authorization', `Bearer ${tokenEquipeA}`);
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('disponivel');

    const listagem = await request(app.getHttpServer()).get('/vagas').set('Authorization', `Bearer ${tokenCoordA}`);
    expect(listagem.body[0].status).toBe('disponivel');
    expect(listagem.body[0].ocupante).toBeNull();
  });
});
