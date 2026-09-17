import { gerarSlug, SLUGS_RESERVADOS } from './slug.util';

describe('gerarSlug (#13)', () => {
  it('normaliza para minúsculas e troca espaços por hífen', () => {
    expect(gerarSlug('Casa da Mulher')).toBe('casa-da-mulher');
  });

  it('remove acentos', () => {
    expect(gerarSlug('Associação São José')).toBe('associacao-sao-jose');
  });

  it('remove caracteres que não são letra/número, colapsando em um único hífen', () => {
    expect(gerarSlug('ONG!! de Proteção   Animal??')).toBe('ong-de-protecao-animal');
  });

  it('remove hífen no começo e no fim', () => {
    expect(gerarSlug('--Genérico--')).toBe('generico');
  });

  it('trunca em 63 caracteres', () => {
    const nomeLongo = 'a'.repeat(100);
    expect(gerarSlug(nomeLongo).length).toBe(63);
  });

  it('nome só com caracteres inválidos gera slug vazio (chamador deve tratar)', () => {
    expect(gerarSlug('!!!')).toBe('');
  });
});

describe('SLUGS_RESERVADOS (#13)', () => {
  it('inclui os slugs reservados usados pela plataforma', () => {
    for (const slug of ['admin', 'api', 'www', 'app', 'suporte', 'metanoia']) {
      expect(SLUGS_RESERVADOS.has(slug)).toBe(true);
    }
  });

  it('não bloqueia um slug legítimo de organização', () => {
    expect(SLUGS_RESERVADOS.has('casa-da-mulher')).toBe(false);
  });
});
