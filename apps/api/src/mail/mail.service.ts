import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { Env } from '../config/env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Envío de correos. Con `SMTP_URL`, por SMTP. Sin él: en pruebas se guardan en `outbox`; en
 * desarrollo se escriben en la consola (con sus enlaces); en producción solo se avisa de que no se
 * ha enviado (los enlaces son credenciales y no deben acabar en los registros).
 */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null;
  private readonly from: string;
  private readonly env: Env['NODE_ENV'];
  /** Correos «enviados» en las pruebas (solo sin `SMTP_URL` y con `NODE_ENV=test`). */
  readonly outbox: MailMessage[] = [];

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('SMTP_URL', { infer: true });
    this.transport = url ? createTransport(url) : null;
    this.from = config.get('MAIL_FROM', { infer: true });
    this.env = config.get('NODE_ENV', { infer: true });
  }

  onModuleInit(): void {
    if (!this.transport && this.env === 'production') {
      this.logger.warn(
        'Correo desactivado (MAIL_DISABLED=true): nadie podrá confirmar su cuenta ni recuperar la contraseña',
      );
    }
  }

  /** Envía el correo. No lanza: un fallo del servidor de correo se registra y ya está. */
  async send(message: MailMessage): Promise<void> {
    if (!this.transport) {
      this.deliverLocally(message);
      return;
    }
    try {
      await this.transport.sendMail({ from: this.from, ...message });
    } catch (error) {
      this.logger.error(`No se pudo enviar «${message.subject}» a ${message.to}: ${String(error)}`);
    }
  }

  private deliverLocally(message: MailMessage): void {
    if (this.env === 'test') {
      this.outbox.push(message);
    } else if (this.env === 'development') {
      this.logger.log(`Correo para ${message.to}: «${message.subject}»\n${message.text}`);
    } else {
      this.logger.warn(
        `Correo sin enviar (falta SMTP_URL) para ${message.to}: «${message.subject}»`,
      );
    }
  }
}
