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
