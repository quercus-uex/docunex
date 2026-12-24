import { HttpStatus } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { RATE_LIMITS, RateLimitService, TooManyAttemptsException } from './rate-limit.service.js';

describe('RateLimitService', () => {
  let time: number;
  let limiter: RateLimitService;
  const rule = { limit: 3, windowMs: 60_000 };

  beforeEach(() => {
    time = 1_000_000;
    limiter = new RateLimitService();
    limiter.now = () => time;
  });

  it('deja pasar hasta el límite y luego responde 429', () => {
    for (let i = 0; i < 3; i++) limiter.consume('k', rule);
    expect(() => limiter.consume('k', rule)).toThrow(TooManyAttemptsException);
  });

  it('el mensaje está en español y dice cuánto esperar', () => {
    for (let i = 0; i < 3; i++) limiter.consume('k', rule);
    try {
      limiter.consume('k', rule);
    } catch (error) {
      expect(error).toBeInstanceOf(TooManyAttemptsException);
      const exception = error as TooManyAttemptsException;
      expect(exception.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect(exception.getResponse()).toMatchObject({
        message: 'Demasiados intentos. Espera un minuto y vuelve a probar.',
        retryAfter: 60,
      });
    }
  });

  it('vuelve a dejar pasar al acabar la ventana', () => {
    for (let i = 0; i < 3; i++) limiter.consume('k', rule);
    time += 60_000;
    expect(() => limiter.consume('k', rule)).not.toThrow();
  });

  it('lleva la cuenta de cada clave por separado', () => {
    for (let i = 0; i < 3; i++) limiter.consume('a', rule);
    expect(() => limiter.consume('b', rule)).not.toThrow();
  });

  it('bloquea tras los fallos registrados y se desbloquea con reset', () => {
    const failures = { limit: 2, windowMs: 15 * 60_000 };
    limiter.assertAvailable('f', failures);
    limiter.record('f', failures);
    limiter.assertAvailable('f', failures);
    limiter.record('f', failures);
    expect(() => limiter.assertAvailable('f', failures)).toThrow(/Espera 15 minutos/);
    limiter.reset('f');
    expect(() => limiter.assertAvailable('f', failures)).not.toThrow();
  });

  it('con lockMs, bloquea poco tiempo desde el último fallo y cada fallo más vuelve a bloquear', () => {
    const failures = { limit: 2, windowMs: 15 * 60_000, lockMs: 5 * 60_000 };
    limiter.record('f', failures);
    limiter.record('f', failures);
    expect(() => limiter.assertAvailable('f', failures)).toThrow(/Espera 5 minutos/);
    time += 5 * 60_000;
    expect(() => limiter.assertAvailable('f', failures)).not.toThrow();
    // Sigue en la ventana: otro fallo, otros 5 minutos.
    limiter.record('f', failures);
    expect(() => limiter.assertAvailable('f', failures)).toThrow(/Espera 5 minutos/);
  });

  describe('intentos de contraseña', () => {
    const ip = '10.0.0.1';
    const failTimes = (count: number, from: string, email: string) => {
      for (let i = 0; i < count; i++) {
        limiter.passwordFailed(from, email);
        // Unos pocos intentos por minuto: que no salte el límite por minuto.
        time += 15_000;
      }
    };

    it('bloquea el correo desde esa IP tras 10 fallos, sin bloquear a otros de la misma IP', () => {
      failTimes(RATE_LIMITS.failuresPerIpEmail.limit, ip, 'ana@unex.es');
      expect(() => limiter.beforePasswordAttempt(ip, 'ana@unex.es')).toThrow(
        TooManyAttemptsException,
      );
      // Misma IP (NAT del campus), otra persona: entra.
      expect(() => limiter.beforePasswordAttempt(ip, 'luis@unex.es')).not.toThrow();
      // La titular, desde otra IP: también.
      expect(() => limiter.beforePasswordAttempt('10.0.0.2', 'ana@unex.es')).not.toThrow();
    });

    it('un acierto borra los fallos de ese correo desde esa IP', () => {
      failTimes(RATE_LIMITS.failuresPerIpEmail.limit - 1, ip, 'ana@unex.es');
      limiter.passwordSucceeded(ip, 'ana@unex.es');
      failTimes(RATE_LIMITS.failuresPerIpEmail.limit - 1, ip, 'ana@unex.es');
      expect(() => limiter.beforePasswordAttempt(ip, 'ana@unex.es')).not.toThrow();
    });

    it('fallos repartidos entre IP: tras 20, el correo queda bloqueado solo 5 minutos', () => {
      for (let i = 0; i < RATE_LIMITS.failuresPerEmail.limit; i++) {
        limiter.passwordFailed(`10.1.0.${i}`, 'ana@unex.es');
      }
      expect(() => limiter.beforePasswordAttempt('10.9.9.9', 'ana@unex.es')).toThrow(
        /Espera 5 minutos/,
      );
      time += 5 * 60_000;
      expect(() => limiter.beforePasswordAttempt('10.9.9.9', 'ana@unex.es')).not.toThrow();
    });

    it('una IP con muchos fallos de muchos correos se bloquea, pero solo tras cientos', () => {
      for (let i = 0; i < RATE_LIMITS.failuresPerIp.limit - 1; i++) {
        limiter.passwordFailed(ip, `persona${i}@unex.es`);
      }
      expect(() => limiter.beforePasswordAttempt(ip, 'nueva@unex.es')).not.toThrow();
      limiter.passwordFailed(ip, 'otra@unex.es');
      expect(() => limiter.beforePasswordAttempt(ip, 'nueva@unex.es')).toThrow(
        TooManyAttemptsException,
      );
    });

    it('limita los intentos por minuto de un correo desde una IP', () => {
      for (let i = 0; i < RATE_LIMITS.loginPerIpEmail.limit; i++) {
        limiter.beforePasswordAttempt(ip, 'ana@unex.es');
      }
      expect(() => limiter.beforePasswordAttempt(ip, 'ana@unex.es')).toThrow(/Espera un minuto/);
      expect(() => limiter.beforePasswordAttempt(ip, 'luis@unex.es')).not.toThrow();
    });
  });
});
