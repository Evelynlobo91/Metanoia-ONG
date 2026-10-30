import { criarEmailService } from './email.module';
import { LogEmailService, MemoriaEmailService, SmtpEmailService } from './email.service';

describe('criarEmailService', () => {
  it('fora de produção, sem configuração, usa o log', () => {
    expect(criarEmailService({})).toBeInstanceOf(LogEmailService);
  });

  it('aceita memória para testes', () => {
    expect(criarEmailService({ EMAIL_TRANSPORTE: 'memoria' })).toBeInstanceOf(MemoriaEmailService);
  });

  it('SMTP configurado vira SmtpEmailService', () => {
    const servico = criarEmailService({ EMAIL_TRANSPORTE: 'smtp', SMTP_HOST: 'smtp.exemplo.org', EMAIL_REMETENTE: 'nao-responda@exemplo.org' });
    expect(servico).toBeInstanceOf(SmtpEmailService);
  });

  it('SMTP sem host ou remetente falha ao subir', () => {
    expect(() => criarEmailService({ EMAIL_TRANSPORTE: 'smtp' })).toThrow('SMTP_HOST e EMAIL_REMETENTE');
  });

  it('em produção, o padrão é SMTP e exige configuração', () => {
    expect(() => criarEmailService({ NODE_ENV: 'production' })).toThrow('SMTP_HOST e EMAIL_REMETENTE');
  });

  it('em produção, recusa log e memória (o link de confirmação não pode ir para o log)', () => {
    expect(() => criarEmailService({ NODE_ENV: 'production', EMAIL_TRANSPORTE: 'log' })).toThrow('não é permitido em produção');
    expect(() => criarEmailService({ NODE_ENV: 'production', EMAIL_TRANSPORTE: 'memoria' })).toThrow('não é permitido em produção');
  });

  it('em produção, recusa dispensar TLS no SMTP', () => {
    expect(() =>
      criarEmailService({ NODE_ENV: 'production', SMTP_HOST: 'smtp.exemplo.org', EMAIL_REMETENTE: 'a@b.org', SMTP_EXIGIR_TLS: 'false' }),
    ).toThrow('SMTP_EXIGIR_TLS=false não é permitido em produção');
  });

  it('transporte desconhecido falha ao subir', () => {
    expect(() => criarEmailService({ EMAIL_TRANSPORTE: 'pombo' })).toThrow('EMAIL_TRANSPORTE desconhecido');
  });

  it('memória guarda as mensagens enviadas', async () => {
    const servico = new MemoriaEmailService();
    await servico.enviar({ para: 'a@b.org', assunto: 'Oi', texto: 'corpo' });
    expect(servico.enviadas).toEqual([{ para: 'a@b.org', assunto: 'Oi', texto: 'corpo' }]);
  });
});
