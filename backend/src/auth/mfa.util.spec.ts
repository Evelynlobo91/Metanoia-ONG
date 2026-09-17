import { authenticator } from 'otplib';
import { gerarSegredoMfa, PAPEIS_COM_MFA_OBRIGATORIO, verificarCodigoMfa } from './mfa.util';

describe('mfa.util (#13)', () => {
  it('PAPEIS_COM_MFA_OBRIGATORIO exige MFA para coordenação e platform_admin, e só para eles', () => {
    expect(PAPEIS_COM_MFA_OBRIGATORIO.has('coordenacao_administracao')).toBe(true);
    expect(PAPEIS_COM_MFA_OBRIGATORIO.has('platform_admin')).toBe(true);
    expect(PAPEIS_COM_MFA_OBRIGATORIO.has('equipe_tecnica')).toBe(false);
    expect(PAPEIS_COM_MFA_OBRIGATORIO.has('voluntaria_plantao')).toBe(false);
    expect(PAPEIS_COM_MFA_OBRIGATORIO.has('financeiro_doacoes')).toBe(false);
  });

  it('verificarCodigoMfa aceita um código válido gerado a partir do mesmo segredo', () => {
    const segredo = gerarSegredoMfa();
    const codigo = authenticator.generate(segredo);
    expect(verificarCodigoMfa(segredo, codigo)).toBe(true);
  });

  it('verificarCodigoMfa rejeita um código incorreto', () => {
    const segredo = gerarSegredoMfa();
    expect(verificarCodigoMfa(segredo, '000000')).toBe(false);
  });

  it('verificarCodigoMfa rejeita um código gerado a partir de outro segredo', () => {
    const segredoA = gerarSegredoMfa();
    const segredoB = gerarSegredoMfa();
    const codigoDeB = authenticator.generate(segredoB);
    expect(verificarCodigoMfa(segredoA, codigoDeB)).toBe(false);
  });

  it('verificarCodigoMfa nunca lança exceção com entrada malformada — só retorna false', () => {
    expect(verificarCodigoMfa('segredo-invalido-!!', 'abc')).toBe(false);
    expect(() => verificarCodigoMfa('', '')).not.toThrow();
  });
});
