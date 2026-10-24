import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Env } from '../config/env.js';
import type { MailMessage, MailService } from '../mail/mail.service.js';
import type { User } from '../users/user.entity.js';
import type { UsersService } from '../users/users.service.js';
import type { AuthTokensService } from './auth-tokens.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const user = {
    id: 'a3c1e2f0-0000-4000-8000-000000000001',
    email: 'ana@unex.es',
    emailVerifiedAt: new Date(),
    sessionVersion: 0,
    oidcSubject: null,
  } as User;
  const jwt = new JwtService({ secret: 'test-secret' });
  const config = {
    get: (key: keyof Env) =>
      ({
        ALLOWED_EMAIL_DOMAINS: ['unex.es', 'alumnos.unex.es'],
        APP_URL: 'https://docunex.example',
      })[key as string],
  } as unknown as ConfigService<Env, true>;
  let sent: MailMessage[];
  let service: AuthService;

  beforeAll(async () => {
    user.passwordHash = await argon2.hash('contraseña-correcta');
  });

  beforeEach(() => {
    sent = [];
    user.emailVerifiedAt = new Date();
    user.sessionVersion = 0;
    const users = {
      findByEmailWithPassword: async (email: string) => (email === user.email ? user : null),
      findByEmail: async (email: string) => (email === user.email ? user : null),
      findById: async (id: string) => (id === user.id ? user : null),
    } as unknown as UsersService;
    const tokens = { issue: async () => 'token' } as unknown as AuthTokensService;
    const mail = { send: async (message: MailMessage) => void sent.push(message) };
    service = new AuthService(users, jwt, tokens, mail as unknown as MailService, config);
  });

  it('acepta la contraseña correcta', async () => {
    await expect(service.login(user.email, 'contraseña-correcta')).resolves.toEqual({
      status: 'ok',
      user: { id: user.id, email: user.email, sessionVersion: 0 },
    });
  });

  it('rechaza una contraseña incorrecta', async () => {
    await expect(service.login(user.email, 'otra')).resolves.toEqual({ status: 'invalid' });
  });

  it('rechaza un correo desconocido', async () => {
    await expect(service.login('nadie@unex.es', 'x')).resolves.toEqual({ status: 'invalid' });
  });

  it('solo dice que falta confirmar el correo si la contraseña es correcta', async () => {
    user.emailVerifiedAt = null;
    await expect(service.login(user.email, 'otra')).resolves.toEqual({ status: 'invalid' });
    await expect(service.login(user.email, 'contraseña-correcta')).resolves.toEqual({
      status: 'unverified',
    });
  });

  it('firma y verifica la sesión', async () => {
    const token = await service.signSession({ id: user.id, email: user.email, sessionVersion: 0 });
    await expect(service.verifySession(token)).resolves.toEqual({ id: user.id, email: user.email });
  });

  it('rechaza tokens manipulados', async () => {
    const token = await service.signSession({ id: user.id, email: user.email, sessionVersion: 0 });
    await expect(service.verifySession(`${token}x`)).resolves.toBeNull();
  });

  it('invalida las sesiones de una versión anterior', async () => {
    const token = await service.signSession({ id: user.id, email: user.email, sessionVersion: 0 });
    user.sessionVersion = 1;
    await expect(service.verifySession(token)).resolves.toBeNull();
  });

  it('las sesiones anteriores a las versiones cuentan como versión 0', async () => {
    const token = await jwt.signAsync({ sub: user.id, email: user.email });
    await expect(service.verifySession(token)).resolves.toEqual({ id: user.id, email: user.email });
  });

  it('rechaza tokens firmados sin usuario', async () => {
    const token = await jwt.signAsync({ typ: 'otro' });
    await expect(service.verifySession(token)).resolves.toBeNull();
  });

  it('solo admite el registro con correos de la UEx', async () => {
    await expect(service.register('ana@gmail.com', 'contraseña-larga')).rejects.toMatchObject({
      response: {
        issues: [
          { path: 'email', message: 'Usa tu correo de la UEx (@unex.es o @alumnos.unex.es)' },
        ],
      },
    });
    expect(sent).toHaveLength(0);
  });

  it('a quien ya tiene cuenta le escribe en vez de crearla', async () => {
    await service.register(user.email, 'contraseña-larga');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: user.email, subject: 'Ya tienes cuenta en DocUNEx' });
    expect(sent[0]?.text).toContain('https://docunex.example/recuperar');
  });
});
