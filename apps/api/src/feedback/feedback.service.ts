import { FEEDBACK_MAX_PER_HOUR, type feedbackInputSchema } from '@docunex/shared';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import type { z } from 'zod';
import type { Env } from '../config/env.js';
import { Feedback } from './feedback.entity.js';

type FeedbackInput = z.output<typeof feedbackInputSchema>;

@Injectable()
export class FeedbackService {
  private readonly logger = new Logger(FeedbackService.name);

  constructor(
    @InjectRepository(Feedback) private readonly feedback: Repository<Feedback>,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Guarda un mensaje; como mucho `FEEDBACK_MAX_PER_HOUR` por usuario y hora. */
  async create(userId: string, input: FeedbackInput, userAgent: string | null): Promise<void> {
    const recent = await this.feedback.countBy({
      userId,
      createdAt: MoreThan(new Date(Date.now() - 60 * 60 * 1000)),
    });
    if (recent >= FEEDBACK_MAX_PER_HOUR) {
      throw new HttpException(
        'Has enviado muchos mensajes seguidos. Espera un rato y vuelve a intentarlo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const saved = await this.feedback.save(
      this.feedback.create({
        userId,
        message: input.message,
        route: input.route,
        appVersion: input.appVersion,
        contactOk: input.contactOk,
        userAgent: userAgent?.slice(0, 500) || null,
      }),
    );

    const supportEmail = this.config.get('SUPPORT_EMAIL', { infer: true });
    if (supportEmail) {
      // TODO(MailService): avisar por correo a SUPPORT_EMAIL de cada mensaje nuevo (id, ruta,
      // mensaje y, solo si `contactOk`, el correo del usuario para responderle). Se conectará con el
      // servicio de correo de las cuentas; mientras tanto se lee con `pnpm feedback:list`.
      this.logger.log(
        `Mensaje de soporte ${saved.id} recibido (aviso a ${supportEmail} pendiente)`,
      );
    }
  }
}
