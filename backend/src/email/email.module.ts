import { Global, Module } from '@nestjs/common';
import { EmailService, LogEmailService, MemoriaEmailService, SmtpEmailService } from './email.service';

type Ambiente = Record<string, string | undefined>;

/**
 * Escolhe o transporte por `EMAIL_TRANSPORTE` (smtp | log | memoria).
 * Em produção só SMTP é aceito: com `log` o link de confirmação iria para o
 * log do servidor, e com `memoria` nunca chegaria a ninguém. A aplicação
 * falha ao subir em vez de cair num transporte inseguro em silêncio (mesmo
 * princípio dos segredos JWT, revisão #28).
 */
export function criarEmailService(env: Ambiente = process.env): EmailService {
  const producao = env.NODE_ENV === 'production';
  const transporte = env.EMAIL_TRANSPORTE ?? (producao ? 'smtp' : 'log');

  if (producao && transporte !== 'smtp') {
    throw new Error(`EMAIL_TRANSPORTE="${transporte}" não é permitido em produção — use smtp`);
  }
  if (producao && env.SMTP_EXIGIR_TLS === 'false') {
    throw new Error('SMTP_EXIGIR_TLS=false não é permitido em produção');
  }

  switch (transporte) {
    case 'smtp': {
      const faltando = ['SMTP_HOST', 'EMAIL_REMETENTE'].filter((nome) => !env[nome]);
      if (faltando.length > 0) {
        throw new Error(`E-mail por SMTP precisa de ${faltando.join(' e ')}`);
      }
      const porta = Number(env.SMTP_PORTA ?? 587);
      return new SmtpEmailService(env.EMAIL_REMETENTE!, {
        host: env.SMTP_HOST!,
        porta,
        seguro: env.SMTP_SEGURO ? env.SMTP_SEGURO === 'true' : porta === 465,
        exigirTls: env.SMTP_EXIGIR_TLS !== 'false',
        usuario: env.SMTP_USUARIO,
        senha: env.SMTP_SENHA,
      });
    }
    case 'log':
      return new LogEmailService();
    case 'memoria':
      return new MemoriaEmailService();
    default:
      throw new Error(`EMAIL_TRANSPORTE desconhecido: "${transporte}" (use smtp, log ou memoria)`);
  }
}

@Global()
@Module({
  providers: [{ provide: EmailService, useFactory: () => criarEmailService() }],
  exports: [EmailService],
})
export class EmailModule {}
