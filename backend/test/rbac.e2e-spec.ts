import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de autorização (#8) — matriz perfil × recurso, mais isolamento
 * entre organizações através da API real (RolesGuard + RLS compostos).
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

describe('RBAC (#8) — matriz de permissões e isolamento entre organizações', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let orgBId: string;
  let pessoaAId: string;
  let pessoaBId: string;

  const tokens: Record<string, string> = {};

  async function login(email: string, comMfa: boolean): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, senha: senhaValida, ...(comMfa ? { codigoMfa: authenticator.generate(mfaSecret) } : {}) });
    if (res.status !== 201) {
      throw new Error(`login falhou para ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    }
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
       values ('Org RBAC A', 'org-rbac-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org RBAC B', 'org-rbac-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgBId = orgB.rows[0].id;

    const papeisOrgA: Array<[string, string, boolean]> = [
      ['coord-rbac@org-a.local', 'coordenacao_administracao', true],
      ['equipe-rbac@org-a.local', 'equipe_tecnica', false],
      ['vol-rbac@org-a.local', 'voluntaria_plantao', false],
      ['fin-rbac@org-a.local', 'financeiro_doacoes', false],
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
       values ($1, 'coord-rbac@org-b.local', $2, 'Coord B', 'coordenacao_administracao', true, $3)`,
      [orgBId, senhaHash, mfaSecret],
    );

    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values (null, 'platform-admin-rbac@teste.local', $1, 'Platform Admin', 'platform_admin', true, $2)`,
      [senhaHash, mfaSecret],
    );

    const pessoaA = await admin.query(
      `insert into pessoa_atendida (organizacao_id, codinome) values ($1, 'Codinome RBAC A') returning id`,
      [orgAId],
    );
    pessoaAId = pessoaA.rows[0].id;
    await admin.query(
      `insert into pessoa_atendida_identificacao (pessoa_atendida_id, organizacao_id, nome_real_cifrado, cpf_cifrado)
       values ($1, $2, pgp_sym_encrypt('Nome Real', 'chave-teste-pgcrypto'), pgp_sym_encrypt('000.000.000-00', 'chave-teste-pgcrypto'))`,
      [pessoaAId, orgAId],
    );

    const pessoaB = await admin.query(
      `insert into pessoa_atendida (organizacao_id, codinome) values ($1, 'Codinome RBAC B') returning id`,
      [orgBId],
    );
    pessoaBId = pessoaB.rows[0].id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    tokens.coordA = await login('coord-rbac@org-a.local', true);
    tokens.equipeA = await login('equipe-rbac@org-a.local', false);
    tokens.volA = await login('vol-rbac@org-a.local', false);
    tokens.finA = await login('fin-rbac@org-a.local', false);
    tokens.coordB = await login('coord-rbac@org-b.local', true);
    tokens.platformAdmin = await login('platform-admin-rbac@teste.local', true);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  describe('GET /pessoas — matriz por perfil', () => {
    it('coordenação vê a lista da própria organização', async () => {
      const res = await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokens.coordA}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].codinome).toBe('Codinome RBAC A');
    });

    it('equipe técnica vê a lista', async () => {
      const res = await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokens.equipeA}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
    });

    it('voluntária vê a lista, mas a resposta nunca contém campos de identificação', async () => {
      const res = await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokens.volA}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      // toEqual com a lista exata já é a prova: qualquer campo de
      // identificação (nome_real, cpf, endereco, telefone, data_nascimento)
      // vazado faria esta comparação falhar.
      expect(Object.keys(res.body[0])).toEqual(['id', 'codinome', 'status']);
    });

    it('financeiro/doações não tem rota de acesso a fichas de acolhimento (403 antes de qualquer query)', async () => {
      const res = await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokens.finA}`);
      expect(res.status).toBe(403);
    });

    it('platform admin não tem acesso de rotina à listagem de fichas de nenhuma organização', async () => {
      const res = await request(app.getHttpServer())
        .get('/pessoas')
        .set('Authorization', `Bearer ${tokens.platformAdmin}`);
      expect(res.status).toBe(403);
    });
  });

  describe('GET /pessoas/:id/identificacao — matriz por perfil', () => {
    it('coordenação acessa a identificação', async () => {
      const res = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaAId}/identificacao`)
        .set('Authorization', `Bearer ${tokens.coordA}`);
      expect(res.status).toBe(200);
      expect(res.body.nome_real).toBe('Nome Real');
      expect(res.body.cpf).toBe('000.000.000-00');
    });

    it('equipe técnica acessa a identificação', async () => {
      const res = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaAId}/identificacao`)
        .set('Authorization', `Bearer ${tokens.equipeA}`);
      expect(res.status).toBe(200);
    });

    it('voluntária NÃO acessa a identificação (403 pelo guard, nem chega a consultar o banco)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaAId}/identificacao`)
        .set('Authorization', `Bearer ${tokens.volA}`);
      expect(res.status).toBe(403);
    });

    it('financeiro NÃO acessa a identificação', async () => {
      const res = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaAId}/identificacao`)
        .set('Authorization', `Bearer ${tokens.finA}`);
      expect(res.status).toBe(403);
    });

    it('platform admin NÃO acessa identificação de nenhuma organização', async () => {
      const res = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaAId}/identificacao`)
        .set('Authorization', `Bearer ${tokens.platformAdmin}`);
      expect(res.status).toBe(403);
    });
  });

  describe('isolamento entre organizações', () => {
    it('coordenação da organização B não vê a pessoa da organização A na listagem', async () => {
      const res = await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokens.coordB}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].codinome).toBe('Codinome RBAC B');
    });

    it('coordenação da organização B não consegue acessar a identificação da pessoa da organização A mesmo sabendo o id', async () => {
      const res = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaAId}/identificacao`)
        .set('Authorization', `Bearer ${tokens.coordB}`);
      expect(res.status).toBe(404);
    });

    it('um organizacao_id manipulado na querystring não muda o resultado (a organização vem só do token)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/pessoas?organizacao_id=${orgBId}`)
        .set('Authorization', `Bearer ${tokens.coordA}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].codinome).toBe('Codinome RBAC A');
    });
  });
});
