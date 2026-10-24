import { type INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { Env } from './config/env.js';
import { securityHeaders } from './http/security.js';
import { DEFAULT_WEB_DIST_DIR, hasWebApp, serveWebApp } from './http/web-app.js';

/** Límite de los cuerpos JSON (los ficheros van aparte, con multer y su propio límite). */
const JSON_BODY_LIMIT = '1mb';

/** Configuración común a `main.ts` y a las pruebas e2e. */
export function configureApp<T extends INestApplication>(app: T): T {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const express = app as unknown as NestExpressApplication;

  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy !== undefined) express.set('trust proxy', parseTrustProxy(trustProxy));
  for (const handler of securityHeaders({ secure: config.get('COOKIE_SECURE', { infer: true }) })) {
    app.use(handler);
  }
  express.useBodyParser('json', { limit: JSON_BODY_LIMIT });

  app.setGlobalPrefix('api');
  app.use(cookieParser());

  const webDir =
    config.get('WEB_DIST_DIR', { infer: true }) ??
    (config.get('NODE_ENV', { infer: true }) === 'production' ? DEFAULT_WEB_DIST_DIR : undefined);
  if (webDir) {
    if (hasWebApp(webDir)) app.use(serveWebApp(webDir));
    else Logger.warn(`No se encuentra la aplicación web en ${webDir}`, 'Bootstrap');
  }

  app.enableShutdownHooks();
  return app;
}

/** `TRUST_PROXY` como lo entiende Express: booleano, número de saltos o lista de redes. */
export function parseTrustProxy(value: string): boolean | number | string {
  if (value === 'true' || value === 'false') return value === 'true';
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}
