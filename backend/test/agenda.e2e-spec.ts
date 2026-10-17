import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de #16 (agenda de atendimentos): CRUD, RBAC, isolamento entre
 * organizações e — o critério de aceite mais específico da issue — que
 * equipe técnica só enxerga/gerencia atendimento de pessoa sob sua própria
 * responsabilidade (responsavel_id, migration 0013), não de toda a
 * organização como nos demais módulos.
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Agenda de atendimentos (#16)', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let equipeAId: string;
  let equipeBId: string;
  let pessoaResponsavelAId: string;
  let pessoaResponsavelBId: string;
  let pessoaSemResponsavelId: string;

  let tokenCoordA: string;
  let tokenEquipeA: string;
  let tokenEquipeB: string;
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
       values ('Org Agenda A', 'org-agenda-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Agenda B', 'org-agenda-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    const orgBId = orgB.rows[0].id;

    const papeisOrgA: Array<[string, string, boolean]> = [
      ['coord-agenda@org-a.local', 'coordenacao_administracao', true],
      ['equipe-a-agenda@org-a.local', 'equipe_tecnica', false],
      ['equipe-b-agenda@org-a.local', 'equipe_tecnica', false],
      ['vol-agenda@org-a.local', 'voluntaria_plantao', false],
      ['fin-agenda@org-a.local', 'financeiro_doacoes', false],
    ];
    const idsPorEmail: Record<string, string> = {};
    for (const [email, papel, mfa] of papeisOrgA) {
      const usuario = await admin.query(
        `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [orgAId, email, senhaHash, email, papel, mfa, mfa ? mfaSecret : null],
      );
      idsPorEmail[email] = usuario.rows[0].id;
    }
    equipeAId = idsPorEmail['equipe-a-agenda@org-a.local'];
    equipeBId = idsPorEmail['equipe-b-agenda@org-a.local'];

    await admin.query(
      `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
       values ($1, 'coord-agenda@org-b.local', $2, 'Coord B', 'coordenacao_administracao', true, $3)`,
      [orgBId, senhaHash, mfaSecret],
    );

    const pessoaA = await admin.query(
      `insert into pessoa_atendida (organizacao_id, codinome, responsavel_id) values ($1, 'Responsabilidade de A', $2) returning id`,
      [orgAId, equipeAId],
    );
    pessoaResponsavelAId = pessoaA.rows[0].id;

    const pessoaB = await admin.query(
      `insert into pessoa_atendida (organizacao_id, codinome, responsavel_id) values ($1, 'Responsabilidade de B', $2) returning id`,
      [orgAId, equipeBId],
    );
    pessoaResponsavelBId = pessoaB.rows[0].id;

    const pessoaSemResponsavel = await admin.query(
      `insert into pessoa_atendida (organizacao_id, codinome) values ($1, 'Sem responsável ainda') returning id`,
      [orgAId],
    );
    pessoaSemResponsavelId = pessoaSemResponsavel.rows[0].id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    tokenCoordA = await login('coord-agenda@org-a.local', true);
    tokenEquipeA = await login('equipe-a-agenda@org-a.local', false);
    tokenEquipeB = await login('equipe-b-agenda@org-a.local', false);
    tokenVolA = await login('vol-agenda@org-a.local', false);
    tokenFinA = await login('fin-agenda@org-a.local', false);
    tokenCoordB = await login('coord-agenda@org-b.local', true);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  describe('RBAC', () => {
    it('voluntária e financeiro não acessam a agenda', async () => {
      const vol = await request(app.getHttpServer()).get('/atendimentos').set('Authorization', `Bearer ${tokenVolA}`);
      expect(vol.status).toBe(403);
      const fin = await request(app.getHttpServer()).get('/atendimentos').set('Authorization', `Bearer ${tokenFinA}`);
      expect(fin.status).toBe(403);
    });
  });

  describe('responsabilidade — equipe técnica só vê/gerencia sua própria (critério de aceite)', () => {
    let atendimentoDeAId: string;
    let atendimentoDeBId: string;

    it('equipe A agenda atendimento para pessoa sob sua responsabilidade', async () => {
      const res = await request(app.getHttpServer())
        .post('/atendimentos')
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ pessoaId: pessoaResponsavelAId, tipo: 'psicologia', dataHora: '2026-02-01T10:00:00.000Z', profissionalNome: 'Dra. Ana' });
      expect(res.status).toBe(201);
      atendimentoDeAId = res.body.id;
    });

    it('equipe B agenda atendimento para pessoa sob SUA responsabilidade', async () => {
      const res = await request(app.getHttpServer())
        .post('/atendimentos')
        .set('Authorization', `Bearer ${tokenEquipeB}`)
        .send({ pessoaId: pessoaResponsavelBId, tipo: 'juridico', dataHora: '2026-02-02T10:00:00.000Z', profissionalNome: 'Dr. Bruno' });
      expect(res.status).toBe(201);
      atendimentoDeBId = res.body.id;
    });

    it('equipe A NÃO consegue agendar atendimento para pessoa sob responsabilidade de B', async () => {
      const res = await request(app.getHttpServer())
        .post('/atendimentos')
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ pessoaId: pessoaResponsavelBId, tipo: 'social', dataHora: '2026-02-03T10:00:00.000Z', profissionalNome: 'Tentativa indevida' });
      expect(res.status).toBe(403);
    });

    it('equipe A NÃO consegue agendar para pessoa ainda sem responsável', async () => {
      const res = await request(app.getHttpServer())
        .post('/atendimentos')
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ pessoaId: pessoaSemResponsavelId, tipo: 'social', dataHora: '2026-02-03T10:00:00.000Z', profissionalNome: 'X' });
      expect(res.status).toBe(403);
    });

    it('equipe A vê só o atendimento da própria responsabilidade na listagem, não o de B', async () => {
      const res = await request(app.getHttpServer()).get('/atendimentos').set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(res.status).toBe(200);
      const ids = res.body.map((a: any) => a.id);
      expect(ids).toContain(atendimentoDeAId);
      expect(ids).not.toContain(atendimentoDeBId);
    });

    it('coordenação vê os atendimentos de A e de B, a agenda inteira da organização', async () => {
      const res = await request(app.getHttpServer()).get('/atendimentos').set('Authorization', `Bearer ${tokenCoordA}`);
      const ids = res.body.map((a: any) => a.id);
      expect(ids).toContain(atendimentoDeAId);
      expect(ids).toContain(atendimentoDeBId);
    });

    it('equipe A não consegue editar nem cancelar o atendimento de B', async () => {
      const editar = await request(app.getHttpServer())
        .patch(`/atendimentos/${atendimentoDeBId}`)
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ profissionalNome: 'Sequestro' });
      expect(editar.status).toBe(404);

      const cancelar = await request(app.getHttpServer())
        .post(`/atendimentos/${atendimentoDeBId}/cancelar`)
        .set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(cancelar.status).toBe(404);
    });

    it('equipe A edita e depois cancela o próprio atendimento', async () => {
      const editar = await request(app.getHttpServer())
        .patch(`/atendimentos/${atendimentoDeAId}`)
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ observacoes: 'Remarcado para o período da tarde' });
      expect(editar.status).toBe(200);
      expect(editar.body.observacoes).toBe('Remarcado para o período da tarde');

      const cancelar = await request(app.getHttpServer())
        .post(`/atendimentos/${atendimentoDeAId}/cancelar`)
        .set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(cancelar.status).toBe(201);
      expect(cancelar.body.status).toBe('cancelado');
    });

    it('GET /atendimentos/:id segue a mesma regra — equipe A lê o próprio, não o de B', async () => {
      const proprio = await request(app.getHttpServer())
        .get(`/atendimentos/${atendimentoDeAId}`)
        .set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(proprio.status).toBe(200);
      expect(proprio.body.pessoa_codinome).toBe('Responsabilidade de A');

      const deB = await request(app.getHttpServer())
        .get(`/atendimentos/${atendimentoDeBId}`)
        .set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(deB.status).toBe(404);
    });

    it('não é possível cancelar de novo, nem editar, um atendimento já cancelado', async () => {
      const cancelarDeNovo = await request(app.getHttpServer())
        .post(`/atendimentos/${atendimentoDeAId}/cancelar`)
        .set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(cancelarDeNovo.status).toBe(404);

      const editar = await request(app.getHttpServer())
        .patch(`/atendimentos/${atendimentoDeAId}`)
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ observacoes: 'Não deveria conseguir' });
      expect(editar.status).toBe(404);
    });
  });

  describe('atribuição de responsável (PATCH /pessoas/:id)', () => {
    it('coordenação atribui responsável (equipe técnica da própria organização)', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/pessoas/${pessoaSemResponsavelId}`)
        .set('Authorization', `Bearer ${tokenCoordA}`)
        .send({ responsavelId: equipeAId });
      expect(res.status).toBe(200);

      // agora equipe A já consegue agendar atendimento para essa pessoa
      const atendimento = await request(app.getHttpServer())
        .post('/atendimentos')
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ pessoaId: pessoaSemResponsavelId, tipo: 'social', dataHora: '2026-02-05T10:00:00.000Z', profissionalNome: 'Assistente social' });
      expect(atendimento.status).toBe(201);
    });

    it('equipe técnica NÃO consegue se atribuir a ficha de outra responsável (escalada para ver a agenda dela)', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/pessoas/${pessoaResponsavelBId}`)
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ responsavelId: equipeAId });
      expect(res.status).toBe(403);

      const pessoa = await admin.query('select responsavel_id from pessoa_atendida where id = $1', [pessoaResponsavelBId]);
      expect(pessoa.rows[0].responsavel_id).toBe(equipeBId);
    });

    it('o banco também barra equipe técnica alterando responsavel_id, mesmo fora da API (trigger da 0013)', async () => {
      await admin.query('begin');
      try {
        await admin.query("select set_config('app.current_papel', 'equipe_tecnica', true)");
        await expect(
          admin.query('update pessoa_atendida set responsavel_id = $1 where id = $2', [equipeAId, pessoaResponsavelBId]),
        ).rejects.toThrow(/apenas coordenacao_administracao/);
      } finally {
        await admin.query('rollback');
      }
    });

    it('rejeita atribuir como responsável alguém que não é equipe_tecnica', async () => {
      const voluntariaId = (await admin.query(`select id from usuario where email = 'vol-agenda@org-a.local'`)).rows[0].id;
      const res = await request(app.getHttpServer())
        .patch(`/pessoas/${pessoaSemResponsavelId}`)
        .set('Authorization', `Bearer ${tokenCoordA}`)
        .send({ responsavelId: voluntariaId });
      expect(res.status).toBe(400);
    });

    it('rejeita atribuir como responsável um usuário de outra organização', async () => {
      const coordBId = (await admin.query(`select id from usuario where email = 'coord-agenda@org-b.local'`)).rows[0].id;
      const res = await request(app.getHttpServer())
        .patch(`/pessoas/${pessoaSemResponsavelId}`)
        .set('Authorization', `Bearer ${tokenCoordA}`)
        .send({ responsavelId: coordBId });
      expect(res.status).toBe(400);
    });
  });

  describe('isolamento entre organizações', () => {
    it('coordenação de outra organização não vê nem gerencia a agenda desta organização', async () => {
      // id de um atendimento real e ainda agendado da organização A — com um
      // id inexistente o 404 não provaria isolamento nenhum.
      const alvo = await admin.query(
        `select id from atendimento where organizacao_id = $1 and status = 'agendado' limit 1`,
        [orgAId],
      );
      const atendimentoDeOrgAId = alvo.rows[0].id;

      const listagem = await request(app.getHttpServer()).get('/atendimentos').set('Authorization', `Bearer ${tokenCoordB}`);
      expect(listagem.body).toEqual([]);

      const leitura = await request(app.getHttpServer())
        .get(`/atendimentos/${atendimentoDeOrgAId}`)
        .set('Authorization', `Bearer ${tokenCoordB}`);
      expect(leitura.status).toBe(404);

      const res = await request(app.getHttpServer())
        .patch(`/atendimentos/${atendimentoDeOrgAId}`)
        .set('Authorization', `Bearer ${tokenCoordB}`)
        .send({ observacoes: 'Sequestro' });
      expect(res.status).toBe(404);

      const cancelar = await request(app.getHttpServer())
        .post(`/atendimentos/${atendimentoDeOrgAId}/cancelar`)
        .set('Authorization', `Bearer ${tokenCoordB}`);
      expect(cancelar.status).toBe(404);

      const intacto = await admin.query('select status, observacoes from atendimento where id = $1', [atendimentoDeOrgAId]);
      expect(intacto.rows[0].status).toBe('agendado');
      expect(intacto.rows[0].observacoes).not.toBe('Sequestro');
    });
  });
});
