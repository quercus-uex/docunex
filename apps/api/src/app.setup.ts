import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import type { Express } from 'express';
import type { Env } from './config/env.js';

/** `TRUST_PROXY` como lo entiende Express: nº de saltos, `true` o una lista de IP/subredes. */
function trustProxyValue(value: string): number | boolean | string {
  if (/^\d+$/.test(value)) return Number(value);
  if (value === 'true' || value === 'false') return value === 'true';
  return value;
}

/** Configuración común a `main.ts` y a las pruebas e2e. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.enableShutdownHooks();
  // Detrás de un proxy inverso, para que el límite de intentos vea la IP real del cliente.
  const trustProxy = app.get(ConfigService<Env, true>).get('TRUST_PROXY', { infer: true });
  if (trustProxy) {
    const express: Express = app.getHttpAdapter().getInstance();
    express.set('trust proxy', trustProxyValue(trustProxy));
  }
  return app;
}
