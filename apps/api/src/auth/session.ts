import type { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import type { SessionUser } from '@docunex/shared';
import type { Env } from '../config/env.js';

export const SESSION_COOKIE = 'docunex_session';

export type AuthenticatedRequest = Request & { user?: SessionUser };

export function sessionCookieOptions(
  env: Pick<Env, 'COOKIE_SECURE' | 'SESSION_TTL_DAYS'>,
): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
    maxAge: env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

function optionsFrom(config: ConfigService<Env, true>): CookieOptions {
  return sessionCookieOptions({
    COOKIE_SECURE: config.get('COOKIE_SECURE', { infer: true }),
    SESSION_TTL_DAYS: config.get('SESSION_TTL_DAYS', { infer: true }),
  });
}

export function setSessionCookie(
  res: Response,
  config: ConfigService<Env, true>,
  token: string,
): void {
  res.cookie(SESSION_COOKIE, token, optionsFrom(config));
}

export function clearSessionCookie(res: Response, config: ConfigService<Env, true>): void {
  const { maxAge: _maxAge, ...options } = optionsFrom(config);
  res.clearCookie(SESSION_COOKIE, options);
}
