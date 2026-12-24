import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Ip,
  Logger,
  NotFoundException,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type AuthProvidersDto,
  type ChangePasswordInput,
  changePasswordSchema,
  EMAIL_NOT_VERIFIED,
  type EmailOnlyInput,
  emailOnlySchema,
  type LoginInput,
  loginSchema,
  type RegisterInput,
  registerSchema,
  type ResetPasswordInput,
  resetPasswordSchema,
  type SessionUser,
  VERIFY_WRONG_PASSWORD,
  type VerifyEmailInput,
  verifyEmailSchema,
} from '@docunex/shared';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { Env } from '../config/env.js';
import { AuthService, type SessionSubject } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';
import {
  OIDC_STATE_COOKIE,
  OIDC_STATE_TTL_SECONDS,
  OidcError,
  OidcService,
} from './oidc.service.js';
import { Public } from './public.decorator.js';
import { RATE_LIMITS, RateLimitService } from './rate-limit.service.js';
import { clearSessionCookie, setSessionCookie } from './session.js';

const INVALID_LINK = 'El enlace no es válido o ha caducado. Pide otro.';

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly oidc: OidcService,
    private readonly limiter: RateLimitService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Cómo se puede entrar y datos públicos para la web (aviso de privacidad). */
  @Public()
  @Get('providers')
  providers(): AuthProvidersDto {
    return {
      sso: this.oidc.enabled ? { label: this.oidc.label, url: '/api/auth/oidc/login' } : null,
      allowedEmailDomains: this.auth.allowedDomains,
      privacyContact: this.config.get('PRIVACY_CONTACT', { infer: true }) ?? null,
      supportContact: this.config.get('SUPPORT_EMAIL', { infer: true }) ?? null,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    this.limiter.beforePasswordAttempt(ip, body.email);

    const result = await this.auth.login(body.email, body.password);
    if (result.status === 'invalid') {
      this.limiter.passwordFailed(ip, body.email);
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }
    this.limiter.passwordSucceeded(ip, body.email);
    if (result.status === 'unverified') {
      throw new ForbiddenException({
        statusCode: 403,
        message: 'Aún no has confirmado tu correo. Abre el enlace que te enviamos o pide otro.',
        code: EMAIL_NOT_VERIFIED,
      });
    }
    return this.openSession(res, result.user);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    clearSessionCookie(res, this.config);
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser): SessionUser {
    return user;
  }

  /** Alta. Responde igual exista o no el correo (no revela qué cuentas hay). */
  @Public()
  @Post('register')
  @HttpCode(204)
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Ip() ip: string,
  ): Promise<void> {
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    this.limiter.consume(`mail:${body.email}`, RATE_LIMITS.mailPerEmail);
    await this.auth.register(body.email, body.password);
  }

  /**
   * Confirma el correo con el enlace y la contraseña elegida al registrarse, y abre la sesión. Los
   * fallos de contraseña cuentan como los del inicio de sesión.
   */
  @Public()
  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailSchema)) body: VerifyEmailInput,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    const email = await this.auth.verificationEmail(body.token);
    if (!email) throw new BadRequestException(INVALID_LINK);
    this.limiter.beforePasswordAttempt(ip, email);

    const result = await this.auth.verifyEmail(body.token, body.password);
    if (result.status === 'wrong_password') {
      this.limiter.passwordFailed(ip, email);
      throw new BadRequestException({
        statusCode: 400,
        message:
          'Esa no es la contraseña que elegiste al crear la cuenta. ¿No la recuerdas? Restablece la contraseña.',
        code: VERIFY_WRONG_PASSWORD,
      });
    }
    if (result.status === 'invalid_link') throw new BadRequestException(INVALID_LINK);
    this.limiter.passwordSucceeded(ip, email);
    return this.openSession(res, result.user);
  }

  @Public()
  @Post('verify-email/resend')
  @HttpCode(204)
  async resendVerification(
    @Body(new ZodValidationPipe(emailOnlySchema)) body: EmailOnlyInput,
    @Ip() ip: string,
  ): Promise<void> {
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    this.limiter.consume(`mail:${body.email}`, RATE_LIMITS.mailPerEmail);
    await this.auth.resendVerification(body.email);
  }

  /** Envía el enlace de recuperación. Responde igual exista o no la cuenta. */
  @Public()
  @Post('password/forgot')
  @HttpCode(204)
  async forgotPassword(
    @Body(new ZodValidationPipe(emailOnlySchema)) body: EmailOnlyInput,
    @Ip() ip: string,
  ): Promise<void> {
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    this.limiter.consume(`mail:${body.email}`, RATE_LIMITS.mailPerEmail);
    await this.auth.forgotPassword(body.email);
  }

  /** Contraseña nueva con el enlace del correo. Cierra las demás sesiones y abre una. */
  @Public()
  @Post('password/reset')
  @HttpCode(200)
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    const user = await this.auth.resetPassword(body.token, body.password);
    if (!user) throw new BadRequestException(INVALID_LINK);
    return this.openSession(res, user);
  }

  /** Cambio de contraseña con sesión. Cierra las demás sesiones; la actual sigue abierta. */
  @Post('password/change')
  @HttpCode(204)
  async changePassword(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    this.limiter.consumePasswordAttempt(ip, user.email);
    const subject = await this.auth.changePassword(user.id, body.currentPassword, body.newPassword);
    await this.openSession(res, subject);
  }

  /** Inicio de sesión único: redirige al proveedor de identidad. */
  @Public()
  @Get('oidc/login')
  async oidcLogin(@Ip() ip: string, @Res() res: Response): Promise<void> {
    if (!this.oidc.enabled) throw new NotFoundException();
    this.limiter.consume(`ip:${ip}`, RATE_LIMITS.perIp);
    try {
      const { url, cookie } = await this.oidc.start();
      res.cookie(OIDC_STATE_COOKIE, cookie, this.oidcCookieOptions());
      res.redirect(302, url);
    } catch (error) {
      this.logger.error(`No se pudo contactar con el proveedor de identidad: ${String(error)}`);
      res.redirect(302, this.appUrl('/login?sso=provider'));
    }
  }

  /** Vuelta del proveedor de identidad. */
  @Public()
  @Get('oidc/callback')
  async oidcCallback(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!this.oidc.enabled) throw new NotFoundException();
    const { maxAge: _maxAge, ...stateOptions } = this.oidcCookieOptions();
    res.clearCookie(OIDC_STATE_COOKIE, stateOptions);
    const search = new URL(req.originalUrl, 'http://localhost').search;
    const cookie: unknown = req.cookies?.[OIDC_STATE_COOKIE];
    try {
      const identity = await this.oidc.finish(
        search,
        typeof cookie === 'string' ? cookie : undefined,
      );
      await this.openSession(res, await this.auth.loginWithSso(identity));
      res.redirect(302, this.appUrl('/'));
    } catch (error) {
      if (!(error instanceof OidcError)) throw error;
      res.redirect(302, this.appUrl(`/login?sso=${error.code}`));
    }
  }

  private async openSession(res: Response, user: SessionSubject): Promise<SessionUser> {
    setSessionCookie(res, this.config, await this.auth.signSession(user));
    return { id: user.id, email: user.email };
  }

  private appUrl(path: string): string {
    return `${this.config.get('APP_URL', { infer: true })}${path}`;
  }

  private oidcCookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      path: '/api/auth/oidc',
      maxAge: OIDC_STATE_TTL_SECONDS * 1000,
    };
  }
}
