import { Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

export interface MensagemEmail {
  para: string;
  assunto: string;
  texto: string;
}

/**
 * Envio de e-mail (#40). Quem envia depende só desta classe abstrata; o
 * transporte é escolhido por `EMAIL_TRANSPORTE` (ver email.module.ts).
 */
export abstract class EmailService {
  abstract enviar(mensagem: MensagemEmail): Promise<void>;
}

/** Produção: qualquer provedor com SMTP (Resend, SES, Brevo, servidor próprio). */
export class SmtpEmailService extends EmailService {
  private readonly transporte: Transporter;

  constructor(
    private readonly remetente: string,
    opcoes: { host: string; porta: number; seguro: boolean; exigirTls: boolean; usuario?: string; senha?: string },
  ) {
    super();
    this.transporte = createTransport({
      host: opcoes.host,
      port: opcoes.porta,
      secure: opcoes.seguro,
      // Sem TLS na porta 587 o nodemailer faria STARTTLS só se o servidor
      // oferecer; exigimos, para a senha e o link nunca trafegarem em claro.
      // Só um servidor de teste local (Mailpit) dispensa, e nunca em produção.
      requireTLS: !opcoes.seguro && opcoes.exigirTls,
      auth: opcoes.usuario ? { user: opcoes.usuario, pass: opcoes.senha } : undefined,
    });
  }

  async enviar(mensagem: MensagemEmail): Promise<void> {
    await this.transporte.sendMail({ from: this.remetente, to: mensagem.para, subject: mensagem.assunto, text: mensagem.texto });
  }
}

/** Desenvolvimento: o e-mail aparece no terminal do backend. Nunca habilitado em produção. */
export class LogEmailService extends EmailService {
  private readonly logger = new Logger('Email');

  async enviar(mensagem: MensagemEmail): Promise<void> {
    this.logger.log(`Para: ${mensagem.para} | Assunto: ${mensagem.assunto}\n${mensagem.texto}`);
  }
}

/** Testes: guarda as mensagens em memória para o teste ler o link enviado. */
export class MemoriaEmailService extends EmailService {
  readonly enviadas: MensagemEmail[] = [];

  async enviar(mensagem: MensagemEmail): Promise<void> {
    this.enviadas.push(mensagem);
  }
}
