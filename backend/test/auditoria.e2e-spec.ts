import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de #24 (log de auditoria): leitura e escrita em ficha geram entrada
 * consultável; o log guarda nomes de campo e nunca valores; só a coordenação
 * da própria organização consulta; e ninguém, nem o dono das tabelas, altera
 * ou apaga entradas (critério de aceite).
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;
const RUNTIME_URL = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = RUNTIME_URL;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.PGCRYPTO_KEY = 'chave-teste-pgcrypto';
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Auditoria (#24)', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();
  const NOME_REAL = 'Maria Sigilosa da Silva';

  let orgAId: string;
  let coordAId: string;
  let equipeAId: string;
  let pessoaId: string;
  let tokenCoordA: string;
  let tokenEquipeA: string;
  let tokenCoordB: string;

  async function login(email: string, comMfa: boolean): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, senha: senhaValida, ...(comMfa ? { codigoMfa: authenticator.generate(mfaSecret) } : {}) });
    if (res.status !== 201) throw new Error(`login falhou para ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.accessToken;
  }

  async function auditoria(token: string, query: Record<string, string> = {}) {
    return request(app.getHttpServer()).get('/auditoria').query(query).set('Authorization', `Bearer ${token}`);
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: ADMIN_URL });
    await admin.connect();

    const senhaHash = await argon2.hash(senhaValida);
    const tipoId = (await admin.query(`select id from tipo_organizacao where chave = 'generico'`)).rows[0].id;

    const criarOrg = async (nome: string) =>
      (
        await admin.query(
          `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
           values ($1, $2, $3, 'ativa', true) returning id`,
          [nome, `${nome.toLowerCase().replace(/\s/g, '-')}-${randomUUID()}`, tipoId],
        )
      ).rows[0].id;
    orgAId = await criarOrg('Org Auditoria A');
    const orgBId = await criarOrg('Org Auditoria B');

    const criarUsuario = async (org: string, email: string, papel: string, mfa: boolean) =>
      (
        await admin.query(
          `insert into usuario (organizacao_id, email, senha_hash, nome, papel, mfa_habilitado, mfa_secret)
           values ($1, $2, $3, $2, $4, $5, $6) returning id`,
          [org, email, senhaHash, papel, mfa, mfa ? mfaSecret : null],
        )
      ).rows[0].id;
    coordAId = await criarUsuario(orgAId, 'coord-audit@org-a.local', 'coordenacao_administracao', true);
    equipeAId = await criarUsuario(orgAId, 'equipe-audit@org-a.local', 'equipe_tecnica', false);
    await criarUsuario(orgBId, 'coord-audit@org-b.local', 'coordenacao_administracao', true);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    tokenCoordA = await login('coord-audit@org-a.local', true);
    tokenEquipeA = await login('equipe-audit@org-a.local', false);
    tokenCoordB = await login('coord-audit@org-b.local', true);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  describe('escrita em ficha gera entrada (trigger)', () => {
    it('criação de ficha pela API vira "criacao" com o autor certo', async () => {
      const res = await request(app.getHttpServer())
        .post('/pessoas')
        .set('Authorization', `Bearer ${tokenEquipeA}`)
        .send({ codinome: 'Ipê' });
      expect(res.status).toBe(201);
      pessoaId = res.body.id;

      const log = await auditoria(tokenCoordA, { recurso: 'pessoa_atendida', recursoId: pessoaId, acao: 'criacao' });
      expect(log.status).toBe(200);
      expect(log.body).toHaveLength(1);
      expect(log.body[0]).toMatchObject({ usuario_id: equipeAId, papel: 'equipe_tecnica', usuario_nome: 'equipe-audit@org-a.local' });
    });

    it('atualização registra só os NOMES dos campos alterados', async () => {
      await request(app.getHttpServer())
        .patch(`/pessoas/${pessoaId}`)
        .set('Authorization', `Bearer ${tokenCoordA}`)
        .send({ codinome: 'Ipê Amarelo' })
        .expect(200);

      const log = await auditoria(tokenCoordA, { recursoId: pessoaId, acao: 'atualizacao' });
      expect(log.body).toHaveLength(1);
      expect(log.body[0].campos).toEqual(['codinome']);
      expect(JSON.stringify(log.body[0])).not.toContain('Ipê Amarelo');
    });

    it('identificação: gravar e ler ficam registrados, sem nenhum valor no log', async () => {
      await request(app.getHttpServer())
        .put(`/pessoas/${pessoaId}/identificacao`)
        .set('Authorization', `Bearer ${tokenCoordA}`)
        .send({ nomeReal: NOME_REAL, cpf: '123.456.789-00' })
        .expect(200);

      const leitura = await request(app.getHttpServer())
        .get(`/pessoas/${pessoaId}/identificacao`)
        .set('Authorization', `Bearer ${tokenEquipeA}`);
      expect(leitura.status).toBe(200);
      expect(leitura.body.nome_real).toBe(NOME_REAL);

      const log = await auditoria(tokenCoordA, { recurso: 'pessoa_atendida_identificacao' });
      const acoes = log.body.map((e: any) => `${e.acao}:${e.papel}`);
      expect(acoes).toContain('criacao:coordenacao_administracao');
      expect(acoes).toContain('leitura:equipe_tecnica');
      const leituraLog = log.body.find((e: any) => e.acao === 'leitura');
      expect(leituraLog.recurso_id).toBe(pessoaId);

      // O histórico da ficha ("quem acessou ou alterou esta ficha") inclui a
      // gravação da identificação, e não só a leitura.
      const historicoFicha = await auditoria(tokenCoordA, { recursoId: pessoaId, recurso: 'pessoa_atendida_identificacao' });
      expect(historicoFicha.body.map((e: any) => e.acao)).toEqual(expect.arrayContaining(['criacao', 'leitura']));

      const tudo = await admin.query('select row_to_json(a)::text as linha from auditoria a where organizacao_id = $1', [orgAId]);
      for (const { linha } of tudo.rows) {
        expect(linha).not.toContain(NOME_REAL);
        expect(linha).not.toContain('123.456.789-00');
      }
    });
  });

  describe('leitura de fichas gera entrada', () => {
    it('listar fichas registra "leitura" com a quantidade, não o conteúdo', async () => {
      await request(app.getHttpServer()).get('/pessoas').set('Authorization', `Bearer ${tokenEquipeA}`).expect(200);
      const log = await auditoria(tokenCoordA, { recurso: 'pessoa_atendida', acao: 'leitura', usuarioId: equipeAId });
      expect(log.body.length).toBeGreaterThanOrEqual(1);
      expect(log.body[0].detalhes).toEqual({ quantidade: 1 });
    });
  });

  describe('quem consulta', () => {
    it('equipe técnica não consulta a auditoria', async () => {
      expect((await auditoria(tokenEquipeA)).status).toBe(403);
    });

    it('coordenação de outra organização não vê nada desta', async () => {
      const log = await auditoria(tokenCoordB, { recursoId: pessoaId });
      expect(log.status).toBe(200);
      expect(log.body).toEqual([]);
    });

    it('paginação por cursor (limite + antesDe) não repete nem pula entrada', async () => {
      const primeira = await auditoria(tokenCoordA, { limite: '2' });
      expect(primeira.body).toHaveLength(2);
      const segunda = await auditoria(tokenCoordA, { limite: '2', antesDe: String(primeira.body[1].id) });
      expect(Number(segunda.body[0].id)).toBeLessThan(Number(primeira.body[1].id));
      const todas = (await auditoria(tokenCoordA, { limite: '4' })).body.map((e: any) => e.id);
      expect([...primeira.body, ...segunda.body].map((e: any) => e.id)).toEqual(todas.slice(0, primeira.body.length + segunda.body.length));
    });
  });

  describe('imutabilidade (critério de aceite)', () => {
    let runtime: Client;

    beforeAll(async () => {
      runtime = new Client({ connectionString: RUNTIME_URL });
      await runtime.connect();
    });
    afterAll(async () => runtime?.end());

    async function comoCoordenacao<T>(fn: () => Promise<T>): Promise<T> {
      await runtime.query('begin');
      try {
        await runtime.query("select set_config('app.current_usuario_id', $1, true)", [coordAId]);
        await runtime.query("select set_config('app.current_organizacao_id', $1, true)", [orgAId]);
        await runtime.query("select set_config('app.current_papel', 'coordenacao_administracao', true)");
        return await fn();
      } finally {
        await runtime.query('rollback');
      }
    }

    it('a role da aplicação, mesmo como coordenação, não altera, apaga nem insere direto', async () => {
      await expect(comoCoordenacao(() => runtime.query(`update auditoria set acao = 'leitura'`))).rejects.toThrow(/permission denied/);
      await expect(comoCoordenacao(() => runtime.query('delete from auditoria'))).rejects.toThrow(/permission denied/);
      await expect(comoCoordenacao(() => runtime.query('truncate auditoria'))).rejects.toThrow(/permission denied/);
      await expect(
        comoCoordenacao(() =>
          runtime.query(`insert into auditoria (organizacao_id, acao, recurso) values ($1, 'leitura', 'forjado')`, [orgAId]),
        ),
      ).rejects.toThrow(/permission denied/);
    });

    it('nem o dono das tabelas altera ou apaga entradas (trigger append-only)', async () => {
      await expect(admin.query(`update auditoria set acao = 'leitura' where organizacao_id = $1`, [orgAId])).rejects.toThrow(/append-only/);
      await expect(admin.query('delete from auditoria where organizacao_id = $1', [orgAId])).rejects.toThrow(/append-only/);
      await expect(admin.query('truncate auditoria')).rejects.toThrow(/append-only/);
    });

    it('a aplicação não executa o expurgo, e o expurgo recusa retenção menor que 5 anos', async () => {
      await expect(comoCoordenacao(() => runtime.query('select expurgar_auditoria()'))).rejects.toThrow(/permission denied/);
      await expect(admin.query(`select expurgar_auditoria(interval '1 year')`)).rejects.toThrow(/mínima/);
      const removidas = await admin.query('select expurgar_auditoria() as n');
      expect(Number(removidas.rows[0].n)).toBe(0);
    });

    it('registrar_leitura usa o autor da sessão, não um informado pelo chamador', async () => {
      const autores = await comoCoordenacao(async () => {
        await runtime.query(`select registrar_leitura('pessoa_atendida', $1)`, [pessoaId]);
        return runtime.query(`select usuario_id, papel from auditoria where recurso_id = $1 and acao = 'leitura' order by id desc limit 1`, [pessoaId]);
      });
      expect(autores.rows[0]).toEqual({ usuario_id: coordAId, papel: 'coordenacao_administracao' });
    });
  });
});
