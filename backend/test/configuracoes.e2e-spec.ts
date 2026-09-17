import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import sharp from 'sharp';
import request = require('supertest');

/**
 * Testes de #38 (configurações institucionais — nome/logo/capa): RBAC,
 * isolamento entre organizações, rejeição de upload malicioso/inválido, e o
 * critério de aceite mais sensível — a imagem salva não carrega o EXIF da
 * imagem original.
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Configurações institucionais (#38)', () => {
  let app: INestApplication;
  let admin: Client;

  const senhaValida = 'Senha-Forte-Teste-123!';
  const mfaSecret = authenticator.generateSecret();

  let orgAId: string;
  let tokenCoordA: string;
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

  async function pngValido(): Promise<Buffer> {
    return sharp({ create: { width: 100, height: 100, channels: 3, background: { r: 10, g: 20, b: 30 } } }).png().toBuffer();
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: ADMIN_URL });
    await admin.connect();

    const senhaHash = await argon2.hash(senhaValida);
    const tipoGenerico = await admin.query(`select id from tipo_organizacao where chave = 'generico'`);
    const tipoId = tipoGenerico.rows[0].id;

    const orgA = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Config A', 'org-config-a-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    orgAId = orgA.rows[0].id;

    const orgB = await admin.query(
      `insert into organizacao (nome, slug, tipo_organizacao_id, status, onboarding_concluido)
       values ('Org Config B', 'org-config-b-' || $1, $2, 'ativa', true) returning id`,
      [randomUUID(), tipoId],
    );
    const orgBId = orgB.rows[0].id;

    const papeisOrgA: Array<[string, string, boolean]> = [
      ['coord-config@org-a.local', 'coordenacao_administracao', true],
      ['equipe-config@org-a.local', 'equipe_tecnica', false],
      ['vol-config@org-a.local', 'voluntaria_plantao', false],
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
       values ($1, 'coord-config@org-b.local', $2, 'Coord B', 'coordenacao_administracao', true, $3)`,
      [orgBId, senhaHash, mfaSecret],
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    tokenCoordA = await login('coord-config@org-a.local', true);
    tokenEquipeA = await login('equipe-config@org-a.local', false);
    tokenVolA = await login('vol-config@org-a.local', false);
    tokenCoordB = await login('coord-config@org-b.local', true);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  it('coordenação lê a configuração da própria organização (nome, sem logo/capa ainda)', async () => {
    const res = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}`).set('Authorization', `Bearer ${tokenCoordA}`);
    expect(res.status).toBe(200);
    expect(res.body.nome).toBe('Org Config A');
    expect(res.body.logoDisponivel).toBe(false);
    expect(res.body.capaDisponivel).toBe(false);
  });

  it('coordenação de outra organização não consegue LER a configuração desta organização', async () => {
    const res = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}`).set('Authorization', `Bearer ${tokenCoordB}`);
    expect(res.status).toBe(403);
  });

  it('coordenação altera o nome da organização', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/organizacoes/${orgAId}`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .send({ nome: 'Casa Exemplo Renomeada' });
    expect(res.status).toBe(200);
    expect(res.body.nome).toBe('Casa Exemplo Renomeada');
  });

  it('equipe técnica não consegue alterar o nome — endpoint restrito a Coordenação', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/organizacoes/${orgAId}`)
      .set('Authorization', `Bearer ${tokenEquipeA}`)
      .send({ nome: 'Tentativa indevida' });
    expect(res.status).toBe(403);
  });

  it('coordenação de outra organização não consegue SOBRESCREVER a configuração desta organização', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/organizacoes/${orgAId}`)
      .set('Authorization', `Bearer ${tokenCoordB}`)
      .send({ nome: 'Sequestro de marca' });
    expect(res.status).toBe(403);

    const conferencia = await admin.query('select nome from organizacao where id = $1', [orgAId]);
    expect(conferencia.rows[0].nome).toBe('Casa Exemplo Renomeada');
  });

  it('rejeita um arquivo que não é imagem, mesmo disfarçado com Content-Type de imagem (executável renomeado)', async () => {
    const arquivoFalso = Buffer.from('MZ' + 'x'.repeat(200)); // assinatura de um .exe, não de uma imagem
    const res = await request(app.getHttpServer())
      .post(`/organizacoes/${orgAId}/logo`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .attach('arquivo', arquivoFalso, { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
  });

  it('voluntária não consegue enviar logo — endpoint restrito a Coordenação', async () => {
    const res = await request(app.getHttpServer())
      .post(`/organizacoes/${orgAId}/logo`)
      .set('Authorization', `Bearer ${tokenVolA}`)
      .attach('arquivo', await pngValido(), { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
  });

  it('coordenação envia um logo PNG válido, que passa a estar disponível publicamente', async () => {
    const upload = await request(app.getHttpServer())
      .post(`/organizacoes/${orgAId}/logo`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .attach('arquivo', await pngValido(), { filename: 'logo.png', contentType: 'image/png' });
    expect(upload.status).toBe(201);

    const config = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}`).set('Authorization', `Bearer ${tokenCoordA}`);
    expect(config.body.logoDisponivel).toBe(true);

    // rota pública — sem Authorization, precisa funcionar antes do login (#39)
    const publico = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}/logo`);
    expect(publico.status).toBe(200);
    expect(publico.headers['content-type']).toBe('image/webp');
    const metadata = await sharp(publico.body as Buffer).metadata();
    expect(metadata.format).toBe('webp');
  });

  it('GET da capa retorna 404 quando a organização nunca enviou uma', async () => {
    const res = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}/capa`);
    expect(res.status).toBe(404);
  });

  it('a imagem salva não carrega o EXIF da imagem original (critério de aceite de #38)', async () => {
    const comExif = await sharp({ create: { width: 200, height: 100, channels: 3, background: { r: 5, g: 5, b: 5 } } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Make: 'ACME-GPS-Device-Teste' } } })
      .toBuffer();
    // confere que a imagem de origem REALMENTE carrega o EXIF, senão o teste não provaria nada
    expect((await sharp(comExif).metadata()).exif).toBeDefined();

    const upload = await request(app.getHttpServer())
      .post(`/organizacoes/${orgAId}/capa`)
      .set('Authorization', `Bearer ${tokenCoordA}`)
      .attach('arquivo', comExif, { filename: 'capa.jpg', contentType: 'image/jpeg' });
    expect(upload.status).toBe(201);

    const publico = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}/capa`);
    expect(publico.status).toBe(200);
    const metadataSalva = await sharp(publico.body as Buffer).metadata();
    expect(metadataSalva.exif).toBeUndefined();
    expect((publico.body as Buffer).toString('latin1')).not.toContain('ACME-GPS-Device-Teste');
  });

  it('coordenação remove o logo, que deixa de estar disponível', async () => {
    const remover = await request(app.getHttpServer()).delete(`/organizacoes/${orgAId}/logo`).set('Authorization', `Bearer ${tokenCoordA}`);
    expect(remover.status).toBe(200);

    const publico = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}/logo`);
    expect(publico.status).toBe(404);

    const config = await request(app.getHttpServer()).get(`/organizacoes/${orgAId}`).set('Authorization', `Bearer ${tokenCoordA}`);
    expect(config.body.logoDisponivel).toBe(false);
  });
});
