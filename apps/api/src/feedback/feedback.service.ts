import { FEEDBACK_MAX_PER_HOUR, type feedbackInputSchema } from '@docunex/shared';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import type { z } from 'zod';
import type { Env } from '../config/env.js';
import { feedbackMail } from '../mail/mail-templates.js';
import { MailService } from '../mail/mail.service.js';
import { User } from '../users/user.entity.js';
import { Feedback } from './feedback.entity.js';

type FeedbackInput = z.output<typeof feedbackInputSchema>;

@Injectable()
export class FeedbackService {
  constructor(
    @InjectRepository(Feedback) private readonly feedback: Repository<Feedback>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly mail: MailService,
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
      const replyTo = saved.contactOk
        ? ((await this.users.findOneBy({ id: userId }))?.email ?? null)
        : null;
      await this.mail.send({
        to: supportEmail,
        ...feedbackMail({ id: saved.id, message: saved.message, route: saved.route, replyTo }),
      });
    }
  }
}
