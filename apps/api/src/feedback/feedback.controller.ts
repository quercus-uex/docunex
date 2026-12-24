import { feedbackInputSchema, type SessionUser } from '@docunex/shared';
import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { FeedbackService } from './feedback.service.js';

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  /** "¿Algo no funciona?": guarda el mensaje con la página, la versión y el navegador. */
  @Post()
  @HttpCode(204)
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(feedbackInputSchema)) body: z.output<typeof feedbackInputSchema>,
    @Headers('user-agent') userAgent: string | undefined,
  ): Promise<void> {
    return this.feedback.create(user.id, body, userAgent ?? null);
  }
}
