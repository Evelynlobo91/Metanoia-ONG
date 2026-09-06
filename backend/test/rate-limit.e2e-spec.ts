import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');

const PGPORT = process.env.PGPORT_TEST ?? '55432';

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
// Limite baixo de propósito — este arquivo testa exatamente o rate limit por
// IP do endpoint de login (ver #7); os demais testes funcionais ficam em
// auth.e2e-spec.ts com um limite alto para não colidir com este mecanismo.
process.env.LOGIN_THROTTLE_LIMIT = '3';

import { AppModule } from '../src/app.module';

describe('Rate limiting do /auth/login (#7)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }, 30_000);

  afterAll(async () => {
    await app?.close();
  });

  it('bloqueia com 429 após exceder o limite de tentativas por IP na janela de tempo', async () => {
    const corpo = { email: 'inexistente@teste.local', senha: 'qualquer' };

    const respostas = [];
    for (let i = 0; i < 4; i++) {
      respostas.push(await request(app.getHttpServer()).post('/auth/login').send(corpo));
    }

    // as 3 primeiras são processadas normalmente pela aplicação (401, e-mail
    // não existe) — só a 4ª deve ser barrada pelo throttler antes de chegar
    // no handler.
    expect(respostas[0].status).toBe(401);
    expect(respostas[1].status).toBe(401);
    expect(respostas[2].status).toBe(401);
    expect(respostas[3].status).toBe(429);
  });
});
