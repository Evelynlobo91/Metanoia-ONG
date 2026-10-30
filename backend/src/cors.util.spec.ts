import { origensCors } from './cors.util';

function aceita(origens: Array<string | RegExp>, origem: string): boolean {
  return origens.some((o) => (typeof o === 'string' ? o === origem : o.test(origem)));
}

describe('origensCors', () => {
  it('sem variável, aceita só o Vite local', () => {
    expect(origensCors(undefined)).toEqual(['http://localhost:5173']);
  });

  it('aceita lista separada por vírgula, ignorando espaços', () => {
    expect(origensCors('http://localhost:5173, https://metanoia.app')).toEqual(['http://localhost:5173', 'https://metanoia.app']);
  });

  it('curinga libera exatamente um rótulo de slug', () => {
    const origens = origensCors('https://*.metanoia.app');
    expect(aceita(origens, 'https://patas-amigas.metanoia.app')).toBe(true);
    expect(aceita(origens, 'https://a.b.metanoia.app')).toBe(false);
    expect(aceita(origens, 'https://metanoia.app')).toBe(false);
    expect(aceita(origens, 'https://maliciosometanoia.app')).toBe(false);
    expect(aceita(origens, 'https://x.metanoia.app.evil.com')).toBe(false);
    expect(aceita(origens, 'http://patas.metanoia.app')).toBe(false);
  });

  it('curinga com porta (desenvolvimento em *.localhost)', () => {
    const origens = origensCors('http://*.localhost:5173');
    expect(aceita(origens, 'http://lar-sereno.localhost:5173')).toBe(true);
    expect(aceita(origens, 'http://lar-sereno.localhost:5174')).toBe(false);
  });

  it('recusa curinga fora do primeiro rótulo', () => {
    expect(() => origensCors('https://app.*.com')).toThrow('CORS_ORIGIN inválido');
    expect(() => origensCors('https://*.*.com')).toThrow('CORS_ORIGIN inválido');
  });
});
