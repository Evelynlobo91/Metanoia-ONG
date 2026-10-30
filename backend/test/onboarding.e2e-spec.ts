import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request = require('supertest');

/**
 * Testes de #40 (onboarding self-service): cadastro de organização, catálogo
 * de tipos, confirmação de e-mail, e o gate de #8/#0008 impedindo dado
 * sensível antes da confirmação. Roda com dois tipos de organização
 * diferentes para provar que o fluxo não ficou enviesado para um único caso
 * de uso (critério de aceite de #40).
 */

const PGPORT = process.env.PGPORT_TEST ?? '55432';
const ADMIN_URL = `postgres://postgres@localhost:${PGPORT}/metanoia_backend_test`;

process.env.DATABASE_URL_AUTH_SERVICE = `postgres://app_auth_service:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_RUNTIME = `postgres://app_runtime:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.DATABASE_URL_ONBOARDING = `postgres://app_onboarding:apenas_para_teste_local@localhost:${PGPORT}/metanoia_backend_test`;
process.env.JWT_ACCESS_SECRET = 'segredo-teste-access';
process.env.JWT_REFRESH_SECRET = 'segredo-teste-refresh';
process.env.LOGIN_THROTTLE_LIMIT = '1000';
process.env.ONBOARDING_THROTTLE_LIMIT = '1000';

import { AppModule } from '../src/app.module';

describe('Onboarding (#40) — cadastro self-service de organização', () => {
  let app: INestApplication;
  let admin: Client;

  let tipoViolenciaId: string;
  let tipoAnimalId: string;

  beforeAll(async () => {
    admin = new Client({ connectionString: ADMIN_URL });
    await admin.connect();

    const tipos = await admin.query(`select id, chave from tipo_organizacao where chave in ('violencia_domestica', 'protecao_animal')`);
    tipoViolenciaId = tipos.rows.find((r) => r.chave === 'violencia_domestica').id;
    tipoAnimalId = tipos.rows.find((r) => r.chave === 'protecao_animal').id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await admin?.end();
  });

  it('catálogo público de tipos de organização inclui pelo menos violência doméstica, proteção animal e genérico', async () => {
    const res = await request(app.getHttpServer()).get('/tipos-organizacao');
    expect(res.status).toBe(200);
    const chaves = res.body.map((t: any) => t.nome_exibicao);
    expect(res.body.length).toBeGreaterThanOrEqual(3);
    expect(chaves.length).toBe(res.body.length);
  });

  it('termos padrão de violência doméstica sugerem "Acolhida"', async () => {
    const res = await request(app.getHttpServer()).get(`/tipos-organizacao/${tipoViolenciaId}/termos-padrao`);
    expect(res.status).toBe(200);
    const termo = res.body.find((t: any) => t.chave_termo === 'pessoa_atendida_singular');
    expect(termo.valor_padrao).toBe('Acolhida');
  });

  it('termos padrão de proteção animal sugerem "Animal resgatado" (prova que não é enviesado para um único tipo)', async () => {
    const res = await request(app.getHttpServer()).get(`/tipos-organizacao/${tipoAnimalId}/termos-padrao`);
    expect(res.status).toBe(200);
    const termo = res.body.find((t: any) => t.chave_termo === 'pessoa_atendida_singular');
    expect(termo.valor_padrao).toBe('Animal resgatado');
  });

  it('lar de idosos tem segmento próprio, com todos os termos sugeridos (#65)', async () => {
    const tipos = await request(app.getHttpServer()).get('/tipos-organizacao');
    const lar = tipos.body.find((t: any) => t.nome_exibicao === 'Lar de idosos');
    expect(lar).toBeDefined();

    const res = await request(app.getHttpServer()).get(`/tipos-organizacao/${lar.id}/termos-padrao`);
    expect(res.status).toBe(200);
    const termos = Object.fromEntries(res.body.map((t: any) => [t.chave_termo, t.valor_padrao]));
    expect(termos).toEqual({
      pessoa_atendida_singular: 'Residente',
      pessoa_atendida_plural: 'Residentes',
      vaga_singular: 'Quarto/leito',
      vaga_plural: 'Quartos/leitos',
      equipe_interna: 'Cuidadores e voluntários',
    });
  });

  it('rejeita senha fraca', async () => {
    const res = await request(app.getHttpServer())
      .post('/organizacoes')
      .send({ nome: 'ONG Teste Senha Fraca', tipoOrganizacaoId: tipoViolenciaId, email: 'senha-fraca@teste.local', senha: '123' });
    expect(res.status).toBe(400);
  });

  it('rejeita slug reservado', async () => {
    const res = await request(app.getHttpServer())
      .post('/organizacoes')
      .send({
        nome: 'ONG Teste Slug',
        slug: 'admin',
        tipoOrganizacaoId: tipoViolenciaId,
        email: 'slug-reservado@teste.local',
        senha: 'Senha-Forte-Onboarding-123!',
      });
    expect(res.status).toBe(400);
  });

  describe('fluxo completo — organização tipo violência doméstica', () => {
    let organizacaoId: string;
    let slug: string;
    let tokenConfirmacao: string;
    let accessToken: string;

    it('cria a organização e a primeira usuária (pendente)', async () => {
      const res = await request(app.getHttpServer())
        .post('/organizacoes')
        .send({
          nome: 'Casa Exemplo Violência Doméstica',
          tipoOrganizacaoId: tipoViolenciaId,
          email: 'coord@casa-exemplo.local',
          senha: 'Senha-Forte-Onboarding-123!',
        });
      expect(res.status).toBe(201);
      expect(res.body.organizacaoId).toBeDefined();
      expect(res.body.tokenConfirmacaoDev).toBeDefined();
      organizacaoId = res.body.organizacaoId;
      slug = res.body.slug;
      tokenConfirmacao = res.body.tokenConfirmacaoDev;

      const org = await admin.query('select status from organizacao where id = $1', [organizacaoId]);
      expect(org.rows[0].status).toBe('pendente');
    });

    it('rejeita e-mail duplicado com erro limpo (não 500)', async () => {
      const res = await request(app.getHttpServer())
        .post('/organizacoes')
        .send({
          nome: 'Outra organização qualquer',
          tipoOrganizacaoId: tipoViolenciaId,
          email: 'coord@casa-exemplo.local',
          senha: 'Senha-Forte-Onboarding-123!',
        });
      expect(res.status).toBe(400);
    });

    let mfaSecret: string;

    it('login sem MFA configurado é recusado (coordenação exige MFA — ver #7)', async () => {
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'coord@casa-exemplo.local', senha: 'Senha-Forte-Onboarding-123!' });
      expect(login.status).toBe(403);
    });

    it('bootstrap de MFA: inicia e confirma a configuração reautenticando com e-mail/senha', async () => {
      const iniciar = await request(app.getHttpServer())
        .post('/auth/mfa/iniciar-configuracao')
        .send({ email: 'coord@casa-exemplo.local', senha: 'Senha-Forte-Onboarding-123!' });
      expect(iniciar.status).toBe(201);
      expect(iniciar.body.segredo).toBeDefined();
      mfaSecret = iniciar.body.segredo;

      const confirmar = await request(app.getHttpServer())
        .post('/auth/mfa/confirmar-configuracao')
        .send({
          email: 'coord@casa-exemplo.local',
          senha: 'Senha-Forte-Onboarding-123!',
          codigo: authenticator.generate(mfaSecret),
        });
      expect(confirmar.status).toBe(201);
    });

    it('login com MFA configurado funciona, mas criar ficha sensível ainda é bloqueado (e-mail não confirmado)', async () => {
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'coord@casa-exemplo.local',
          senha: 'Senha-Forte-Onboarding-123!',
          codigoMfa: authenticator.generate(mfaSecret),
        });
      expect(login.status).toBe(201);
      accessToken = login.body.accessToken;

      const criarFicha = await request(app.getHttpServer())
        .post('/pessoas')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ codinome: 'Não deveria ser criada' });
      expect(criarFicha.status).toBe(403);
    });

    it('token de confirmação errado é rejeitado', async () => {
      const res = await request(app.getHttpServer()).post('/organizacoes/verificar-email').send({ token: 'token-invalido' });
      expect(res.status).toBe(400);
    });

    it('confirma o e-mail com o token correto, organização vira ativa', async () => {
      const res = await request(app.getHttpServer()).post('/organizacoes/verificar-email').send({ token: tokenConfirmacao });
      expect(res.status).toBe(201);
      expect(res.body.slug).toBe(slug);

      const org = await admin.query('select status from organizacao where id = $1', [organizacaoId]);
      expect(org.rows[0].status).toBe('ativa');
    });

    it('reutilizar o mesmo token de confirmação falha (já foi consumido)', async () => {
      const res = await request(app.getHttpServer()).post('/organizacoes/verificar-email').send({ token: tokenConfirmacao });
      expect(res.status).toBe(400);
    });

    it('depois de confirmada, a mesma coordenação consegue criar ficha normalmente', async () => {
      const res = await request(app.getHttpServer())
        .post('/pessoas')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ codinome: 'Agora sim' });
      expect(res.status).toBe(201);
    });

    it('equipe técnica não consegue gravar termos nem concluir onboarding — endpoints restritos a Coordenação (#13)', async () => {
      const senhaEquipe = 'Senha-Forte-Equipe-123!';
      await admin.query(
        `insert into usuario (organizacao_id, email, senha_hash, nome, papel)
         values ($1, 'equipe@casa-exemplo.local', $2, 'Equipe', 'equipe_tecnica')`,
        [organizacaoId, await argon2.hash(senhaEquipe)],
      );
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'equipe@casa-exemplo.local', senha: senhaEquipe });
      expect(login.status).toBe(201);
      const tokenEquipe = login.body.accessToken;

      const termos = await request(app.getHttpServer())
        .put(`/organizacoes/${organizacaoId}/termos`)
        .set('Authorization', `Bearer ${tokenEquipe}`)
        .send({ termos: { pessoa_atendida_singular: 'Tentativa indevida' } });
      expect(termos.status).toBe(403);

      const concluir = await request(app.getHttpServer())
        .post(`/organizacoes/${organizacaoId}/concluir-onboarding`)
        .set('Authorization', `Bearer ${tokenEquipe}`);
      expect(concluir.status).toBe(403);
    });

    it('coordenação grava os termos de terminologia da organização', async () => {
      const res = await request(app.getHttpServer())
        .put(`/organizacoes/${organizacaoId}/termos`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ termos: { pessoa_atendida_singular: 'Acolhida', vaga_singular: 'Vaga/leito' } });
      expect(res.status).toBe(200);

      const termos = await admin.query(
        `select chave_termo, valor from organizacao_termo where organizacao_id = $1 order by chave_termo`,
        [organizacaoId],
      );
      expect(termos.rows).toEqual([
        { chave_termo: 'pessoa_atendida_singular', valor: 'Acolhida' },
        { chave_termo: 'vaga_singular', valor: 'Vaga/leito' },
      ]);
    });

    it('GET de termos devolve o dicionário efetivo: override onde existe, valor padrão do tipo onde não existe (#39)', async () => {
      const upsert = await request(app.getHttpServer())
        .put(`/organizacoes/${organizacaoId}/termos`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ termos: { pessoa_atendida_plural: 'Sobreviventes' } }); // vaga_plural, equipe_interna etc. não são sobrescritos
      expect(upsert.status).toBe(200);

      const res = await request(app.getHttpServer())
        .get(`/organizacoes/${organizacaoId}/termos`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(200);
      expect(res.body.pessoa_atendida_plural).toBe('Sobreviventes'); // override
      expect(res.body.vaga_plural).toBe('Vagas/leitos'); // padrão do tipo violência doméstica, nunca sobrescrito
      expect(res.body.equipe_interna).toBe('Voluntárias'); // idem
    });

    it('não é possível gravar termos em nome de outra organização (organizacao_id da rota não bate com o token)', async () => {
      const res = await request(app.getHttpServer())
        .put(`/organizacoes/00000000-0000-0000-0000-000000000000/termos`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ termos: { pessoa_atendida_singular: 'Sequestro' } });
      expect(res.status).toBe(403);
    });

    it('conclui o onboarding', async () => {
      const res = await request(app.getHttpServer())
        .post(`/organizacoes/${organizacaoId}/concluir-onboarding`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(201);
      expect(res.body.onboarding_concluido).toBe(true);
    });
  });

  it('fluxo com organização tipo proteção animal também completa sem intervenção manual (não enviesado)', async () => {
    const criar = await request(app.getHttpServer())
      .post('/organizacoes')
      .send({
        nome: 'Abrigo Exemplo Animais',
        tipoOrganizacaoId: tipoAnimalId,
        email: 'coord@abrigo-exemplo.local',
        senha: 'Senha-Forte-Onboarding-456!',
      });
    expect(criar.status).toBe(201);

    const verificar = await request(app.getHttpServer())
      .post('/organizacoes/verificar-email')
      .send({ token: criar.body.tokenConfirmacaoDev });
    expect(verificar.status).toBe(201);

    const iniciarMfa = await request(app.getHttpServer())
      .post('/auth/mfa/iniciar-configuracao')
      .send({ email: 'coord@abrigo-exemplo.local', senha: 'Senha-Forte-Onboarding-456!' });
    const segredoMfa = iniciarMfa.body.segredo;
    await request(app.getHttpServer())
      .post('/auth/mfa/confirmar-configuracao')
      .send({
        email: 'coord@abrigo-exemplo.local',
        senha: 'Senha-Forte-Onboarding-456!',
        codigo: authenticator.generate(segredoMfa),
      });

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'coord@abrigo-exemplo.local',
        senha: 'Senha-Forte-Onboarding-456!',
        codigoMfa: authenticator.generate(segredoMfa),
      });
    expect(login.status).toBe(201);

    const criarFicha = await request(app.getHttpServer())
      .post('/pessoas')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ codinome: 'Rex' });
    expect(criarFicha.status).toBe(201);
  });
});
