import { validarSenhaForte } from './password.util';

describe('validarSenhaForte (#13)', () => {
  it('aceita uma senha que cumpre todas as regras', () => {
    expect(validarSenhaForte('Senha-Forte-123!')).toEqual([]);
  });

  it('rejeita senha curta demais', () => {
    expect(validarSenhaForte('Ab1!')).toContain('A senha deve ter pelo menos 12 caracteres');
  });

  it('rejeita senha sem letra minúscula', () => {
    expect(validarSenhaForte('SENHA-FORTE-123!')).toContain('A senha deve conter ao menos uma letra minúscula');
  });

  it('rejeita senha sem letra maiúscula', () => {
    expect(validarSenhaForte('senha-forte-123!')).toContain('A senha deve conter ao menos uma letra maiúscula');
  });

  it('rejeita senha sem número', () => {
    expect(validarSenhaForte('Senha-Forte-Aaa!')).toContain('A senha deve conter ao menos um número');
  });

  it('rejeita senha sem símbolo', () => {
    expect(validarSenhaForte('SenhaForte123')).toContain('A senha deve conter ao menos um símbolo');
  });

  it('acumula todos os erros de uma senha que viola várias regras ao mesmo tempo', () => {
    expect(validarSenhaForte('abc')).toEqual([
      'A senha deve ter pelo menos 12 caracteres',
      'A senha deve conter ao menos uma letra maiúscula',
      'A senha deve conter ao menos um número',
      'A senha deve conter ao menos um símbolo',
    ]);
  });
});
