import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de #15 (financeiro/doações): CRUD de doações e despesas, isolamento
 * entre organizações, RBAC (só Coordenação/Financeiro — nem equipe técnica
 * nem voluntária), e a reafirmação explícita pedida pelo critério de aceite:
 * financeiro continua sem acesso a pessoa_atendida. Relatório exportável em
 * CSV e PDF.
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Financeiro e doações (#15)', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let tokenCoordA: string;
  let tokenFinA: string;
  let tokenEquipeA: string;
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
       values ('Org Financeiro A', 'org-financeiro-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Financeiro B', 'org-financeiro-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    const orgBId = orgB.rows[0].id;

    const papeisOrgA: Array<[string, string, boolean]> = [
      ['coord-fin@org-a.local', 'coordenacao_administracao', true],
      ['financeiro-fin@org-a.local', 'financeiro_doacoes', false],
      ['equipe-fin@org-a.local', 'equipe_tecnica', false],
      ['vol-fin@org-a.local', 'voluntaria_plantao', false],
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
       values ($1, 'coord-fin@org-b.local', $2, 'Coord B', 'coordenacao_administracao', true, $3)`,
      [orgBId, senhaHash, mfaSecret],
    );

    const pessoaA = await admin.query(
      `insert into pessoa_atendida (organizacao_id, codinome) values ($1, 'Codinome Financeiro A') returning id`,
      [orgAId],
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    tokenCoordA = await login('coord-fin@org-a.local', true);
    tokenFinA = await login('financeiro-fin@org-a.local', false);
    tokenEquipeA = await login('equipe-fin@org-a.local', false);
    tokenVolA = await login('vol-fin@org-a.local', false);
    tokenCoordB = await login('coord-fin@org-b.local', true);

    void pessoaA;
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  describe('RBAC — só Coordenação e Financeiro/Doações', () => {
    it('equipe técnica não acessa doações nem despesas', async () => {
      const doacoes = await request(app.getHttpServer()).get('/financeiro/doacoes').set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(doacoes.status).toBe(403);
      const despesas = await request(app.getHttpServer()).get('/financeiro/despesas').set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(despesas.status).toBe(403);
    });

    it('voluntária de plantão não acessa doações nem despesas', async () => {
      const res = await request(app.getHttpServer()).get('/financeiro/doacoes').set('Authorization', `Bearer ${tokenVolA}`);
      expect(res.status).toBe(403);
    });

    it('financeiro/doações continua SEM acesso a fichas de acolhimento (critério de aceite de #15)', async () => {
      const lista = await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokenFinA}`);
      expect(lista.status).toBe(403);

      const pessoaId = (await admin.query(`select id from pessoa_atendida where organizacao_id = $1`, [orgAId])).rows[0].id;
      const identificacao = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaId}/identificacao`)
        .set('Authorization', `Bearer ${tokenFinA}`);
      expect(identificacao.status).toBe(403);
    });
  });

  describe('doações — CRUD e validação', () => {
    let doacaoDinheiroId: string;
    let doacaoItemId: string;

    it('rejeita doação em dinheiro sem valor', async () => {
      const res = await request(app.getHttpServer())
        .post('/financeiro/doacoes')
        .set('Authorization', `Bearer ${tokenFinA}`)
        .send({ tipo: 'dinheiro' });
      expect(res.status).toBe(400);
    });

    it('rejeita doação de item sem descrição', async () => {
      const res = await request(app.getHttpServer())
        .post('/financeiro/doacoes')
        .set('Authorization', `Bearer ${tokenFinA}`)
        .send({ tipo: 'alimento' });
      expect(res.status).toBe(400);
    });

    it('financeiro registra uma doação em dinheiro', async () => {
      const res = await request(app.getHttpServer())
        .post('/financeiro/doacoes')
        .set('Authorization', `Bearer ${tokenFinA}`)
        .send({ tipo: 'dinheiro', valor: 150.5, doadorNome: 'Ana Beatriz', dataDoacao: '2026-01-10' });
      expect(res.status).toBe(201);
      expect(Number(res.body.valor)).toBe(150.5);
      doacaoDinheiroId = res.body.id;
    });

    it('coordenação registra uma doação em item', async () => {
      const res = await request(app.getHttpServer())
        .post('/financeiro/doacoes')
        .set('Authorization', `Bearer ${tokenCoordA}`)
        .send({ tipo: 'alimento', descricao: '20kg de arroz e feijão' });
      expect(res.status).toBe(201);
      expect(res.body.descricao).toBe('20kg de arroz e feijão');
      doacaoItemId = res.body.id;
    });

    it('lista as doações da organização', async () => {
      const res = await request(app.getHttpServer()).get('/financeiro/doacoes').set('Authorization', `Bearer ${tokenFinA}`);
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThanOrEqual(2);
    });

    it('atualiza uma doação', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/financeiro/doacoes/${doacaoDinheiroId}`)
        .set('Authorization', `Bearer ${tokenFinA}`)
        .send({ observacoes: 'Depósito confirmado' });
      expect(res.status).toBe(200);
      expect(res.body.observacoes).toBe('Depósito confirmado');
    });

    it('coordenação de outra organização não vê nem edita a doação desta organização', async () => {
      const listagem = await request(app.getHttpServer()).get('/financeiro/doacoes').set('Authorization', `Bearer ${tokenCoordB}`);
      expect(listagem.body).toEqual([]);

      const edicao = await request(app.getHttpServer())
        .patch(`/financeiro/doacoes/${doacaoDinheiroId}`)
        .set('Authorization', `Bearer ${tokenCoordB}`)
        .send({ observacoes: 'Sequestro' });
      expect(edicao.status).toBe(404);
    });

    it('remove uma doação', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/financeiro/doacoes/${doacaoItemId}`)
        .set('Authorization', `Bearer ${tokenFinA}`);
      expect(res.status).toBe(200);

      const listagem = await request(app.getHttpServer()).get('/financeiro/doacoes').set('Authorization', `Bearer ${tokenFinA}`);
      expect(listagem.body.find((d: any) => d.id === doacaoItemId)).toBeUndefined();
    });
  });

  describe('despesas — CRUD e validação', () => {
    let despesaId: string;

    it('rejeita despesa com valor zero ou negativo', async () => {
      const res = await request(app.getHttpServer())
        .post('/financeiro/despesas')
        .set('Authorization', `Bearer ${tokenFinA}`)
        .send({ categoria: 'fixa', descricao: 'Aluguel', valor: 0 });
      expect(res.status).toBe(400);
    });

    it('registra uma despesa fixa', async () => {
      const res = await request(app.getHttpServer())
        .post('/financeiro/despesas')
        .set('Authorization', `Bearer ${tokenFinA}`)
        .send({ categoria: 'fixa', descricao: 'Aluguel do imóvel', valor: 1200, dataDespesa: '2026-01-05' });
      expect(res.status).toBe(201);
      despesaId = res.body.id;
    });

    it('registra uma despesa variável', async () => {
      const res = await request(app.getHttpServer())
        .post('/financeiro/despesas')
        .set('Authorization', `Bearer ${tokenCoordA}`)
        .send({ categoria: 'variavel', descricao: 'Material de limpeza', valor: 85.9 });
      expect(res.status).toBe(201);
    });

    it('atualiza e depois remove uma despesa', async () => {
      const atualizacao = await request(app.getHttpServer())
        .patch(`/financeiro/despesas/${despesaId}`)
        .set('Authorization', `Bearer ${tokenFinA}`)
        .send({ valor: 1250 });
      expect(atualizacao.status).toBe(200);
      expect(Number(atualizacao.body.valor)).toBe(1250);

      const remocao = await request(app.getHttpServer())
        .delete(`/financeiro/despesas/${despesaId}`)
        .set('Authorization', `Bearer ${tokenFinA}`);
      expect(remocao.status).toBe(200);
    });
  });

  describe('relatório exportável', () => {
    it('exporta CSV com as colunas esperadas', async () => {
      const res = await request(app.getHttpServer()).get('/financeiro/relatorio/csv').set('Authorization', `Bearer ${tokenCoordA}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.text.split('\n')[0]).toBe('Tipo,Categoria,Descrição,Doador,Valor,Data,Observações');
      expect(res.text).toContain('Ana Beatriz');
    });

    it('exporta PDF válido (assinatura %PDF)', async () => {
      const res = await request(app.getHttpServer())
        .get('/financeiro/relatorio/pdf')
        .set('Authorization', `Bearer ${tokenFinA}`)
        .buffer(true)
        .parse((response, callback) => {
          const dados: Buffer[] = [];
          response.on('data', (parte: Buffer) => dados.push(parte));
          response.on('end', () => callback(null, Buffer.concat(dados)));
        });
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      const corpo = res.body as Buffer;
      expect(corpo.subarray(0, 4).toString('latin1')).toBe('%PDF');
    });

    it('equipe técnica não acessa o relatório', async () => {
      const res = await request(app.getHttpServer()).get('/financeiro/relatorio/csv').set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(res.status).toBe(403);
    });
  });

  describe('organização pendente', () => {
    it('coordenação de organização ainda pendente não consegue registrar doação nem despesa', async () => {
      const senhaHash = await argon2.hash(senhaValida);
      const tipoGenerico = await admin.query(`select id from tipo_organizacao where chave = 'generico'`);
      const orgPendente = await admin.query(
        `insert into organizacao (nome, slug, tipo_organizacao_id, status)
         values ('Org Financeiro Pendente', 'org-financeiro-pendente-' || $1, $2, 'pendente') returning id`,
        [randomUUID(), tipoGenerico.rows[0].id],
      );
      await admin.query(
        `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
         values ($1, 'coord-fin-pendente@org.local', $2, 'Coord Pendente', 'coordenacao_administracao', true, $3)`,
        [orgPendente.rows[0].id, senhaHash, mfaSecret],
      );
      const tokenPendente = await login('coord-fin-pendente@org.local', true);

      const doacao = await request(app.getHttpServer())
        .post('/financeiro/doacoes')
        .set('Authorization', `Bearer ${tokenPendente}`)
        .send({ tipo: 'dinheiro', valor: 10 });
      expect(doacao.status).toBe(403);

      const despesa = await request(app.getHttpServer())
        .post('/financeiro/despesas')
        .set('Authorization', `Bearer ${tokenPendente}`)
        .send({ categoria: 'variavel', descricao: 'Teste', valor: 10 });
      expect(despesa.status).toBe(403);
    });
  });
});
