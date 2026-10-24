import { HttpStatus } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { RateLimitService, TooManyAttemptsException } from './rate-limit.service.js';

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
});
