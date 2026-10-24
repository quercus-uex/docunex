import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { OidcError, OidcService } from './oidc.service.js';

const client = vi.hoisted(() => ({
  discovery: vi.fn(),
  randomPKCECodeVerifier: vi.fn(() => 'verificador'),
  calculatePKCECodeChallenge: vi.fn(async () => 'reto'),
  randomState: vi.fn(() => 'estado'),
  randomNonce: vi.fn(() => 'nonce'),
  buildAuthorizationUrl: vi.fn(
    (_config: unknown, params: Record<string, string>) =>
      new URL(`https://idp.example/authorize?${new URLSearchParams(params)}`),
  ),
  authorizationCodeGrant: vi.fn(),
  fetchUserInfo: vi.fn(),
}));

vi.mock('openid-client', () => client);

const ENV: Partial<Env> = {
  APP_URL: 'https://docunex.example',
  JWT_SECRET: 'secreto-de-pruebas-secreto-de-pruebas',
  OIDC_ISSUER: 'https://idp.example',
  OIDC_CLIENT_ID: 'docunex',
  OIDC_CLIENT_SECRET: 'secreto',
  OIDC_LABEL: 'Entrar con tu cuenta de la UEx',
  ALLOWED_EMAIL_DOMAINS: ['unex.es', 'alumnos.unex.es'],
};

function createService(env: Partial<Env> = ENV): OidcService {
  const config = { get: (key: keyof Env) => env[key] } as unknown as ConfigService<Env, true>;
  return new OidcService(config, new JwtService({ secret: 'otro-secreto' }));
}

function grantReturning(claims: Record<string, unknown>) {
  client.authorizationCodeGrant.mockResolvedValue({
    access_token: 'acceso',
    claims: () => ({ sub: 'sujeto-1', ...claims }),
  });
}

describe('OidcService', () => {
  let service: OidcService;

  beforeEach(() => {
    vi.clearAllMocks();
    client.discovery.mockResolvedValue({ configuracion: true });
    service = createService();
  });

  it('solo está activo con emisor y cliente', () => {
    expect(service.enabled).toBe(true);
    expect(createService({ ...ENV, OIDC_ISSUER: undefined }).enabled).toBe(false);
  });

  it('redirige al proveedor con PKCE, estado y nonce', async () => {
    const { url, cookie } = await service.start();
    const params = new URL(url).searchParams;
    expect(params.get('redirect_uri')).toBe('https://docunex.example/api/auth/oidc/callback');
    expect(params.get('code_challenge')).toBe('reto');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('state')).toBe('estado');
    expect(params.get('nonce')).toBe('nonce');
    expect(params.get('scope')).toContain('email');
    expect(cookie).toBeTypeOf('string');
    expect(client.discovery).toHaveBeenCalledWith(
      new URL('https://idp.example'),
      'docunex',
      'secreto',
    );
  });

  it('canjea el código comprobando estado, nonce y PKCE', async () => {
    const { cookie } = await service.start();
    grantReturning({ email: 'Ana@UNEX.es', email_verified: true });
    await expect(service.finish('?code=abc&state=estado', cookie)).resolves.toEqual({
      subject: 'sujeto-1',
      email: 'ana@unex.es',
    });
    const [, currentUrl, checks] = client.authorizationCodeGrant.mock.calls[0] as [
      unknown,
      URL,
      Record<string, unknown>,
    ];
    expect(currentUrl.href).toBe(
      'https://docunex.example/api/auth/oidc/callback?code=abc&state=estado',
    );
    expect(checks).toEqual({
      pkceCodeVerifier: 'verificador',
      expectedState: 'estado',
      expectedNonce: 'nonce',
      idTokenExpected: true,
    });
  });

  it('pide el correo a userinfo si no viene en el id_token', async () => {
    const { cookie } = await service.start();
    grantReturning({});
    client.fetchUserInfo.mockResolvedValue({
      sub: 'sujeto-1',
      email: 'ana@alumnos.unex.es',
      email_verified: true,
    });
    await expect(service.finish('?code=abc', cookie)).resolves.toEqual({
      subject: 'sujeto-1',
      email: 'ana@alumnos.unex.es',
    });
    expect(client.fetchUserInfo).toHaveBeenCalledWith(
      { configuracion: true },
      'acceso',
      'sujeto-1',
    );
  });

  it('exige el correo confirmado', async () => {
    const { cookie } = await service.start();
    grantReturning({ email: 'ana@unex.es', email_verified: false });
    await expect(service.finish('?code=abc', cookie)).rejects.toMatchObject({ code: 'email' });
  });

  it('exige un dominio permitido', async () => {
    const { cookie } = await service.start();
    grantReturning({ email: 'ana@gmail.com', email_verified: true });
    await expect(service.finish('?code=abc', cookie)).rejects.toMatchObject({ code: 'domain' });
  });

  it('rechaza la vuelta sin la cookie de estado o con una manipulada', async () => {
    await expect(service.finish('?code=abc', undefined)).rejects.toMatchObject({ code: 'state' });
    const { cookie } = await service.start();
    await expect(service.finish('?code=abc', `${cookie}x`)).rejects.toBeInstanceOf(OidcError);
    expect(client.authorizationCodeGrant).not.toHaveBeenCalled();
  });

  it('traduce los errores del proveedor', async () => {
    const { cookie } = await service.start();
    client.authorizationCodeGrant.mockRejectedValue(new Error('state mismatch'));
    await expect(service.finish('?code=abc', cookie)).rejects.toMatchObject({ code: 'provider' });
  });

  it('reintenta el descubrimiento si falló', async () => {
    client.discovery.mockRejectedValueOnce(new Error('caído'));
    await expect(service.start()).rejects.toThrow('caído');
    await expect(service.start()).resolves.toHaveProperty('url');
    expect(client.discovery).toHaveBeenCalledTimes(2);
  });
});
