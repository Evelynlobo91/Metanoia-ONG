import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de #9 (cadastro de acolhidas): CRUD da ficha, cifragem real em
 * repouso (pgcrypto) e round-trip de decifragem, tudo contra Postgres real.
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';
process.env.PGCRYPTO_KEY = 'chave-teste-pgcrypto';

import { AppModule } from '../src/app.module';

describe('Cadastro de acolhidas (#9) — CRUD e cifragem real', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let orgBId: string;
  let tokenCoordA: string;
  let tokenVolA: string;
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
       values ('Org Pessoas A', 'org-pessoas-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Pessoas B', 'org-pessoas-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgBId = orgB.rows[0].id;

    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values ($1, 'coord-pessoas@org-a.local', $2, 'Coord A', 'coordenacao_administracao', true, $3)`,
      [orgAId, senhaHash, mfaSecret],
    );
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel)
       values ($1, 'vol-pessoas@org-a.local', $2, 'Vol A', 'voluntaria_plantao')`,
      [orgAId, senhaHash],
    );
    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values ($1, 'coord-pessoas@org-b.local', $2, 'Coord B', 'coordenacao_administracao', true, $3)`,
      [orgBId, senhaHash, mfaSecret],
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    tokenCoordA = await login('coord-pessoas@org-a.local', true);
    tokenVolA = await login('vol-pessoas@org-a.local', false);
    tokenCoordB = await login('coord-pessoas@org-b.local', true);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  let pessoaId: string;

  it('coordenação cria uma nova ficha', async () => {
    const res = await request(app.getHttpServer())
      .post('/pessoas')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ codinome: 'Codinome Teste 9' });
    expect(res.status).toBe(201);
    expect(res.body.codinome).toBe('Codinome Teste 9');
    expect(res.body.status).toBe('ativo');
    pessoaId = res.body.id;
  });

  /**
   * Achado da revisão de controle de acesso (#28): `pessoa_atendida.vaga_id`
   * é uma foreign key comum, não filtrada por RLS — antes desta correção,
   * era possível vincular a ficha diretamente a uma vaga de OUTRA
   * organização enviando `vagaId` no corpo, sem passar pelas checagens de
   * POST /vagas/:id/ocupar. Prova que o campo agora é ignorado nas duas
   * rotas (o vínculo só existe através de /vagas/:id/ocupar).
   */
  it('vagaId no corpo de POST /pessoas é ignorado, mesmo apontando para vaga de outra organização', async () => {
    const vagaDeOutraOrg = await admin.query(
      `insert into vaga (organizacao_id, identificador) values ($1, 'Vaga sigilosa de B') returning id`,
      [orgBId],
    );

    const res = await request(app.getHttpServer())
      .post('/pessoas')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ codinome: 'Tentativa de vínculo cross-tenant', vagaId: vagaDeOutraOrg.rows[0].id });
    expect(res.status).toBe(201);

    const linha = await admin.query('select vaga_id from pessoa_atendida where id = $1', [res.body.id]);
    expect(linha.rows[0].vaga_id).toBeNull();
  });

  it('vagaId no corpo de PATCH /pessoas/:id também é ignorado', async () => {
    const ficha = await request(app.getHttpServer())
      .post('/pessoas')
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ codinome: 'Ficha para tentativa de PATCH' });

    const vagaDeOutraOrg = await admin.query(
      `insert into vaga (organizacao_id, identificador) values ($1, 'Vaga sigilosa de B 2') returning id`,
      [orgBId],
    );

    const res = await request(app.getHttpServer())
      .patch(`/pessoas/${ficha.body.id}`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ vagaId: vagaDeOutraOrg.rows[0].id });
    expect(res.status).toBe(200);

    const linha = await admin.query('select vaga_id from pessoa_atendida where id = $1', [ficha.body.id]);
    expect(linha.rows[0].vaga_id).toBeNull();
  });

  it('voluntária não consegue criar ficha', async () => {
    const res = await request(app.getHttpServer())
      .post('/pessoas')
      .set('Authorization', `Bearer ${tokenVolA}`)
      .send({ codinome: 'Tentativa indevida' });
    expect(res.status).toBe(403);
  });

  it('exige nomeReal na primeira gravação da identificação', async () => {
    const res = await request(app.getHttpServer())
      .put(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ cpf: '000.000.000-00' });
    expect(res.status).toBe(400);
  });

  it('grava a identificação e o dado fica realmente cifrado no banco (não em texto claro)', async () => {
    const res = await request(app.getHttpServer())
      .put(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ nomeReal: 'Maria da Silva Real', cpf: '123.456.789-00' });
    expect(res.status).toBe(200);

    // critério de aceite de #9: verificável via consulta direta ao dump
    const bruto = await admin.query(
      `select nome_real_cifrado, cpf_cifrado from pessoa_atendida_identificacao where pessoa_atendida_id = $1`,
      [pessoaId],
    );
    const nomeBuffer: Buffer = bruto.rows[0].nome_real_cifrado;
    expect(Buffer.isBuffer(nomeBuffer)).toBe(true);
    expect(nomeBuffer.toString('latin1')).not.toContain('Maria da Silva Real');
    const cpfBuffer: Buffer = bruto.rows[0].cpf_cifrado;
    expect(cpfBuffer.toString('latin1')).not.toContain('123.456.789-00');
  });

  it('coordenação lê a identificação e recebe os valores corretos decifrados (round-trip)', async () => {
    const res = await request(app.getHttpServer())
      .get(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenCoordA}`);
    expect(res.status).toBe(200);
    expect(res.body.nome_real).toBe('Maria da Silva Real');
    expect(res.body.cpf).toBe('123.456.789-00');
  });

  it('atualização parcial da identificação preserva os campos não enviados', async () => {
    const put = await request(app.getHttpServer())
      .put(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ telefone: '(11) 90000-0000' });
    expect(put.status).toBe(200);

    const get = await request(app.getHttpServer())
      .get(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenCoordA}`);
    expect(get.body.nome_real).toBe('Maria da Silva Real'); // preservado
    expect(get.body.cpf).toBe('123.456.789-00'); // preservado
    expect(get.body.telefone).toBe('(11) 90000-0000'); // novo
  });

  it('voluntária não consegue gravar nem ler identificação', async () => {
    const put = await request(app.getHttpServer())
      .put(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenVolA}`)
      .send({ nomeReal: 'Tentativa indevida' });
    expect(put.status).toBe(403);

    const get = await request(app.getHttpServer())
      .get(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenVolA}`);
    expect(get.status).toBe(403);
  });

  it('voluntária não consegue atualizar (PATCH) a ficha — endpoint restrito a Coordenação/Equipe técnica (#13)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/pessoas/${pessoaId}`)
      .set('Authorization', `Bearer ${tokenVolA}`)
      .send({ codinome: 'Tentativa indevida de edição' });
    expect(res.status).toBe(403);
  });

  it('atualiza o status da ficha para desligada', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/pessoas/${pessoaId}`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ status: 'desligado' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('desligado');

    const listagem = await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokenCoordA}`);
    expect(listagem.body.find((p: any) => p.id === pessoaId).status).toBe('desligado');
  });

  it('coordenação de outra organização não consegue atualizar nem ler a ficha/identificação desta pessoa', async () => {
    const patch = await request(app.getHttpServer())
      .patch(`/pessoas/${pessoaId}`)
      .set('Authorization', `Bearer ${tokenCoordB}`)
      .send({ codinome: 'Sequestro de dado' });
    expect(patch.status).toBe(404);

    const getIdent = await request(app.getHttpServer())
      .get(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenCoordB}`);
    expect(getIdent.status).toBe(404);

    const putIdent = await request(app.getHttpServer())
      .put(`/pessoas/${pessoaId}/identificacao`)
      .set('Authorization', `Bearer ${tokenCoordB}`)
      .send({ nomeReal: 'Sequestro de dado' });
    expect(putIdent.status).toBe(404);
  });
});
