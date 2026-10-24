import {
  type AccountDto,
  type DeleteAccountInput,
  deleteAccountSchema,
  type SessionUser,
} from '@docunex/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Ip,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RATE_LIMITS, RateLimitService } from '../auth/rate-limit.service.js';
import { clearSessionCookie } from '../auth/session.js';
import { contentDisposition } from '../common/content-disposition.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { Env } from '../config/env.js';
import { AccountService } from './account.service.js';

/** La cuenta del usuario: sus datos, la exportación completa y el borrado (RGPD). */
@Controller('account')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly limiter: RateLimitService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get()
  get(@CurrentUser() user: SessionUser): Promise<AccountDto> {
    return this.account.get(user.id);
  }

  /** Todos tus datos y ficheros en un ZIP. */
  @Get('export')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  async export(@CurrentUser() user: SessionUser): Promise<StreamableFile> {
    const { data, filename } = await this.account.export(user.id);
    return new StreamableFile(data, {
      type: 'application/zip',
      length: data.length,
      disposition: contentDisposition('attachment', filename),
    });
  }

  /** Borra la cuenta y todo lo suyo, y cierra la sesión. */
  @Delete()
  @HttpCode(204)
  async delete(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(deleteAccountSchema)) body: DeleteAccountInput,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    // La confirmación es la contraseña: mismo límite que el inicio de sesión.
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    this.limiter.consume(`login:email:${user.email}`, RATE_LIMITS.loginPerEmail);
    await this.account.delete(user.id, body.confirmation);
    clearSessionCookie(res, this.config);
  }
}
