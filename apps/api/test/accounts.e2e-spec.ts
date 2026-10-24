import { EMAIL_NOT_VERIFIED } from '@docunex/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RateLimitService } from '../src/auth/rate-limit.service.js';
import { MailService } from '../src/mail/mail.service.js';
import { UsersService } from '../src/users/users.service.js';
import { createTestApp, type TestApp } from './support/app.js';

const PASSWORD = 'contraseña-de-ana';

describe('Cuentas: registro, confirmación y contraseñas (e2e)', () => {
  let app: TestApp;
  let mail: MailService;
  const http = () => request(app.getHttpServer());

  /** Último correo enviado a la dirección. */
  function lastMailTo(to: string) {
    const message = mail.outbox.findLast((candidate) => candidate.to === to);
    if (!message) throw new Error(`No hay correos para ${to}`);
    return message;
  }

  function tokenFrom(text: string, path: string): string {
    const match = new RegExp(`${path}\\?token=([\\w-]+)`).exec(text);
    if (!match?.[1]) throw new Error(`El correo no tiene enlace a ${path}`);
    return match[1];
  }

  async function registerAndVerify(email: string, password = PASSWORD) {
    await http().post('/api/auth/register').send({ email, password }).expect(204);
    const token = tokenFrom(lastMailTo(email).text, '/verificar');
    await http().post('/api/auth/verify-email').send({ token }).expect(200);
  }

  async function login(email: string, password = PASSWORD) {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').send({ email, password }).expect(200);
    return agent;
  }

  beforeAll(async () => {
    app = await createTestApp();
    mail = app.get(MailService);
  });

  beforeEach(() => {
    mail.outbox.length = 0;
    app.get(RateLimitService).clear();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/auth/providers es público y dice cómo entrar', async () => {
    const { body } = await http().get('/api/auth/providers').expect(200);
    expect(body).toEqual({
      sso: null,
      allowedEmailDomains: ['unex.es', 'alumnos.unex.es'],
      privacyContact: null,
    });
    await http().get('/api/auth/oidc/login').expect(404);
  });

  describe('registro', () => {
    it('solo admite correos de la UEx', async () => {
      for (const email of ['ana@gmail.com', 'ana@otro.unex.es']) {
        const { body } = await http()
          .post('/api/auth/register')
          .send({ email, password: PASSWORD })
          .expect(400);
        expect(body.issues).toEqual([
          { path: 'email', message: 'Usa tu correo de la UEx (@unex.es o @alumnos.unex.es)' },
        ]);
      }
      expect(mail.outbox).toHaveLength(0);
    });

    it('exige una contraseña de al menos 10 caracteres', async () => {
      const { body } = await http()
        .post('/api/auth/register')
        .send({ email: 'ana@unex.es', password: 'corta' })
        .expect(400);
      expect(body.issues[0]).toMatchObject({ path: 'password' });
    });

    it('registra, pide confirmar el correo y después deja entrar', async () => {
      await http()
        .post('/api/auth/register')
        .send({ email: ' Ana@UNEX.es ', password: PASSWORD })
        .expect(204);
      const message = lastMailTo('ana@unex.es');
      expect(message.subject).toBe('Confirma tu correo en DocUNEx');
      expect(message.html).toContain('http://localhost:5173/verificar?token=');

      // Sin confirmar no entra; con la contraseña mal, ni siquiera se dice que falta confirmar.
      await http()
        .post('/api/auth/login')
        .send({ email: 'ana@unex.es', password: 'otra-contraseña' })
        .expect(401);
      const refused = await http()
        .post('/api/auth/login')
        .send({ email: 'ana@unex.es', password: PASSWORD })
        .expect(403);
      expect(refused.body).toMatchObject({ code: EMAIL_NOT_VERIFIED });
      expect(refused.headers['set-cookie']).toBeUndefined();

      // Pide otro enlace: el nuevo vale.
      await http().post('/api/auth/verify-email/resend').send({ email: 'ana@unex.es' }).expect(204);
      const token = tokenFrom(lastMailTo('ana@unex.es').text, '/verificar');

      const agent = request.agent(app.getHttpServer());
      const verified = await agent.post('/api/auth/verify-email').send({ token }).expect(200);
      expect(verified.body).toMatchObject({ email: 'ana@unex.es' });
      await agent.get('/api/auth/me').expect(200);

      // El enlace es de un solo uso.
      const reused = await http().post('/api/auth/verify-email').send({ token }).expect(400);
      expect(reused.body.message).toBe('El enlace no es válido o ha caducado. Pide otro.');

      await login('ana@unex.es');
    });

    it('acepta @alumnos.unex.es', async () => {
      await registerAndVerify('luis@alumnos.unex.es');
      await login('luis@alumnos.unex.es');
    });

    it('no revela si el correo ya tiene cuenta', async () => {
      const existing = await http()
        .post('/api/auth/register')
        .send({ email: 'ana@unex.es', password: 'otra-contraseña-larga' })
        .expect(204);
      const fresh = await http()
        .post('/api/auth/register')
        .send({ email: 'nueva@unex.es', password: 'otra-contraseña-larga' })
        .expect(204);
      expect(existing.body).toEqual(fresh.body);
      expect(existing.text).toBe(fresh.text);

      // A quien ya tiene cuenta se le recuerda por correo, y su contraseña no cambia.
      const message = lastMailTo('ana@unex.es');
      expect(message.subject).toBe('Ya tienes cuenta en DocUNEx');
      expect(message.text).toContain('http://localhost:5173/recuperar');
      await login('ana@unex.es');
      await http()
        .post('/api/auth/login')
        .send({ email: 'ana@unex.es', password: 'otra-contraseña-larga' })
        .expect(401);
    });

    it('volver a registrarse sin haber confirmado cambia la contraseña pendiente', async () => {
      await http()
        .post('/api/auth/register')
        .send({ email: 'eva@unex.es', password: 'primera-contraseña' })
        .expect(204);
      await http()
        .post('/api/auth/register')
        .send({ email: 'eva@unex.es', password: 'segunda-contraseña' })
        .expect(204);
      const token = tokenFrom(lastMailTo('eva@unex.es').text, '/verificar');
      await http().post('/api/auth/verify-email').send({ token }).expect(200);
      await login('eva@unex.es', 'segunda-contraseña');
      await http()
        .post('/api/auth/login')
        .send({ email: 'eva@unex.es', password: 'primera-contraseña' })
        .expect(401);
    });

    it('los usuarios creados desde la consola ya están confirmados', async () => {
      await app.get(UsersService).upsertWithPassword('consola@example.com', PASSWORD);
      await login('consola@example.com');
    });
  });

  describe('recuperar la contraseña', () => {
    beforeAll(async () => {
      app.get(RateLimitService).clear();
      await registerAndVerify('rosa@unex.es');
    });

    it('responde igual exista o no la cuenta, y solo escribe si existe', async () => {
      const unknown = await http()
        .post('/api/auth/password/forgot')
        .send({ email: 'nadie@unex.es' })
        .expect(204);
      const known = await http()
        .post('/api/auth/password/forgot')
        .send({ email: 'rosa@unex.es' })
        .expect(204);
      expect(unknown.text).toBe(known.text);
      expect(mail.outbox.map((message) => message.to)).toEqual(['rosa@unex.es']);
      expect(mail.outbox[0]?.subject).toBe('Recupera tu contraseña de DocUNEx');
    });

    it('restablece con el enlace, cierra las demás sesiones y abre una nueva', async () => {
      const laptop = await login('rosa@unex.es');
      const phone = await login('rosa@unex.es');
      await http().post('/api/auth/password/forgot').send({ email: 'rosa@unex.es' }).expect(204);
      const token = tokenFrom(lastMailTo('rosa@unex.es').text, '/restablecer');

      await http().post('/api/auth/password/reset').send({ token, password: 'corta' }).expect(400);

      const browser = request.agent(app.getHttpServer());
      await browser
        .post('/api/auth/password/reset')
        .send({ token, password: 'contraseña-nueva-de-rosa' })
        .expect(200);
      await browser.get('/api/auth/me').expect(200);
      await laptop.get('/api/auth/me').expect(401);
      await phone.get('/api/auth/me').expect(401);

      await http()
        .post('/api/auth/login')
        .send({ email: 'rosa@unex.es', password: PASSWORD })
        .expect(401);
      await login('rosa@unex.es', 'contraseña-nueva-de-rosa');

      // De un solo uso.
      await http()
        .post('/api/auth/password/reset')
        .send({ token, password: 'otra-contraseña-mas' })
        .expect(400);
    });

    it('rechaza enlaces inventados', async () => {
      await http()
        .post('/api/auth/password/reset')
        .send({ token: 'inventado', password: 'contraseña-cualquiera' })
        .expect(400);
    });
  });

  describe('cambiar la contraseña', () => {
    beforeAll(async () => {
      app.get(RateLimitService).clear();
      await registerAndVerify('pepe@unex.es');
    });

    it('exige sesión', async () => {
      await http()
        .post('/api/auth/password/change')
        .send({ currentPassword: PASSWORD, newPassword: 'contraseña-nueva' })
        .expect(401);
    });

    it('comprueba la contraseña actual', async () => {
      const agent = await login('pepe@unex.es');
      const { body } = await agent
        .post('/api/auth/password/change')
        .send({ currentPassword: 'no-es-esta', newPassword: 'contraseña-nueva' })
        .expect(400);
      expect(body.issues).toEqual([
        { path: 'currentPassword', message: 'La contraseña actual no es correcta' },
      ]);
    });

    it('cambia la contraseña, mantiene la sesión actual y cierra las demás', async () => {
      const current = await login('pepe@unex.es');
      const other = await login('pepe@unex.es');
      await current
        .post('/api/auth/password/change')
        .send({ currentPassword: PASSWORD, newPassword: 'contraseña-nueva-de-pepe' })
        .expect(204);
      await current.get('/api/auth/me').expect(200);
      await other.get('/api/auth/me').expect(401);
      expect(lastMailTo('pepe@unex.es').subject).toBe('Tu contraseña de DocUNEx ha cambiado');
      await login('pepe@unex.es', 'contraseña-nueva-de-pepe');
    });
  });

  describe('límite de intentos', () => {
    beforeAll(async () => {
      app.get(RateLimitService).clear();
      await registerAndVerify('marta@unex.es');
    });

    afterAll(() => {
      app.get(RateLimitService).now = Date.now;
    });

    it('responde 429 al sexto intento en un minuto con el mismo correo', async () => {
      for (let i = 0; i < 5; i++) {
        await http()
          .post('/api/auth/login')
          .send({ email: 'marta@unex.es', password: 'incorrecta' })
          .expect(401);
      }
      const { body } = await http()
        .post('/api/auth/login')
        .send({ email: 'marta@unex.es', password: PASSWORD })
        .expect(429);
      expect(body.message).toBe('Demasiados intentos. Espera un minuto y vuelve a probar.');
    });

    it('bloquea el correo tras muchos fallos seguidos, aunque pase el minuto', async () => {
      const limiter = app.get(RateLimitService);
      let time = Date.now();
      limiter.now = () => time;
      // Diez fallos, cinco por minuto para no topar con el límite por minuto.
      for (let round = 0; round < 2; round++) {
        for (let i = 0; i < 5; i++) {
          await http()
            .post('/api/auth/login')
            .send({ email: 'marta@unex.es', password: 'incorrecta' })
            .expect(401);
        }
        time += 61_000;
      }
      const { body } = await http()
        .post('/api/auth/login')
        .send({ email: 'marta@unex.es', password: PASSWORD })
        .expect(429);
      expect(body.message).toMatch(/^Demasiados intentos\. Espera \d+ minutos/);
      // Pasado el bloqueo, vuelve a entrar.
      time += 15 * 60_000;
      await http()
        .post('/api/auth/login')
        .send({ email: 'marta@unex.es', password: PASSWORD })
        .expect(200);
    });

    it('limita los correos de recuperación a una misma dirección', async () => {
      for (let i = 0; i < 3; i++) {
        await http().post('/api/auth/password/forgot').send({ email: 'marta@unex.es' }).expect(204);
      }
      await http().post('/api/auth/password/forgot').send({ email: 'marta@unex.es' }).expect(429);
      await http()
        .post('/api/auth/register')
        .send({ email: 'marta@unex.es', password: PASSWORD })
        .expect(429);
      await http()
        .post('/api/auth/verify-email/resend')
        .send({ email: 'marta@unex.es' })
        .expect(429);
    });

    it('limita las peticiones desde una misma IP', async () => {
      app.get(RateLimitService).clear();
      let last = 0;
      for (let i = 0; i < 61; i++) {
        const response = await http()
          .post('/api/auth/password/reset')
          .send({ token: 'inventado', password: 'contraseña-cualquiera' });
        last = response.status;
      }
      expect(last).toBe(429);
    });
  });
});
