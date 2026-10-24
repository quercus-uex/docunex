import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

const BASE = {
  DATABASE_URL: 'postgres://docunex:docunex@localhost:5432/docunex',
  JWT_SECRET: 'x'.repeat(32),
};

describe('validateEnv: cuentas y acceso', () => {
  it('por defecto admite @unex.es y @alumnos.unex.es y no tiene SSO ni SMTP', () => {
    const env = validateEnv(BASE);
    expect(env.ALLOWED_EMAIL_DOMAINS).toEqual(['unex.es', 'alumnos.unex.es']);
    expect(env.APP_URL).toBe('http://localhost:5173');
    expect(env.SMTP_URL).toBeUndefined();
    expect(env.OIDC_ISSUER).toBeUndefined();
  });

  it('trata las variables vacías como no definidas y normaliza la lista de dominios', () => {
    const env = validateEnv({
      ...BASE,
      SMTP_URL: '',
      OIDC_ISSUER: '',
      APP_URL: 'https://docunex.unex.es/',
      ALLOWED_EMAIL_DOMAINS: ' UNEX.es ',
    });
    expect(env.SMTP_URL).toBeUndefined();
    expect(env.OIDC_ISSUER).toBeUndefined();
    expect(env.APP_URL).toBe('https://docunex.unex.es');
    expect(env.ALLOWED_EMAIL_DOMAINS).toEqual(['unex.es']);
  });

  it('exige al menos un dominio', () => {
    expect(() => validateEnv({ ...BASE, ALLOWED_EMAIL_DOMAINS: ' , ' })).toThrow(
      /Indica al menos un dominio/,
    );
  });
});

describe('validateEnv: producción', () => {
  const PRODUCTION = {
    ...BASE,
    NODE_ENV: 'production',
    STORAGE_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    APP_URL: 'https://docunex.unex.es',
    SMTP_URL: 'smtp://usuario:clave@smtp.unex.es:587',
    MAIL_FROM: 'DocUNEx <no-responder@unex.es>',
  };

  function errorOf(raw: Record<string, unknown>): string {
    try {
      validateEnv(raw);
    } catch (error) {
      return (error as Error).message;
    }
    return '';
  }

  it('arranca con todo configurado y activa la cookie segura', () => {
    const env = validateEnv(PRODUCTION);
    expect(env.APP_URL).toBe('https://docunex.unex.es');
    expect(env.MAIL_FROM).toBe('DocUNEx <no-responder@unex.es>');
    expect(env.COOKIE_SECURE).toBe(true);
  });

  it('exige APP_URL: no hay dirección por defecto', () => {
    expect(errorOf({ ...PRODUCTION, APP_URL: '' })).toMatch(/APP_URL es obligatoria en producción/);
  });

  it('exige SMTP_URL y MAIL_FROM, y dice todo lo que falta a la vez', () => {
    const message = errorOf({
      ...PRODUCTION,
      APP_URL: undefined,
      SMTP_URL: undefined,
      MAIL_FROM: undefined,
    });
    expect(message).toMatch(/APP_URL es obligatoria/);
    expect(message).toMatch(/SMTP_URL es obligatoria en producción.*MAIL_DISABLED=true/);
    expect(message).toMatch(/MAIL_FROM es obligatoria/);
  });

  it('arranca sin correo solo con MAIL_DISABLED=true', () => {
    const env = validateEnv({
      ...PRODUCTION,
      SMTP_URL: undefined,
      MAIL_FROM: undefined,
      MAIL_DISABLED: 'true',
    });
    expect(env.SMTP_URL).toBeUndefined();
    expect(env.MAIL_DISABLED).toBe(true);
  });

  it('sigue exigiendo la clave de cifrado', () => {
    expect(errorOf({ ...PRODUCTION, STORAGE_ENCRYPTION_KEY: undefined })).toMatch(
      /STORAGE_ENCRYPTION_KEY es obligatoria en producción/,
    );
  });
});
