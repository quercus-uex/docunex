import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

export interface RateLimitRule {
  /** Intentos permitidos en la ventana. */
  limit: number;
  windowMs: number;
}

interface Counter {
  count: number;
  resetAt: number;
}

const MINUTE = 60_000;

/** Límites de las rutas de acceso. Por IP son más holgados: en la UEx muchos salen por la misma. */
export const RATE_LIMITS = {
  /** Cualquier petición a login, registro, recuperación… */
  perIp: { limit: 60, windowMs: MINUTE },
  /** Intentos de inicio de sesión con un mismo correo. */
  loginPerEmail: { limit: 5, windowMs: MINUTE },
  /** Correos enviados a una misma dirección (confirmación, recuperación): evita inundarla. */
  mailPerEmail: { limit: 3, windowMs: 15 * MINUTE },
  /** Bloqueo tras muchos fallos seguidos con un mismo correo. */
  failuresPerEmail: { limit: 10, windowMs: 15 * MINUTE },
  /** Bloqueo tras muchos fallos desde una misma IP (probar contraseñas de muchos correos). */
  failuresPerIp: { limit: 50, windowMs: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

export class TooManyAttemptsException extends HttpException {
  constructor(retryAfterMs: number) {
    const minutes = Math.max(1, Math.ceil(retryAfterMs / MINUTE));
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message:
          minutes <= 1
            ? 'Demasiados intentos. Espera un minuto y vuelve a probar.'
            : `Demasiados intentos. Espera ${minutes} minutos y vuelve a probar.`,
        retryAfter: Math.ceil(retryAfterMs / 1000),
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/**
 * Límite de intentos en memoria, con ventanas fijas por clave (`login:ip:1.2.3.4`). Basta para un
 * único proceso de la API; con varios, cada uno lleva su cuenta.
 *
 * No se usa `@nestjs/throttler` porque cuenta todas las peticiones por igual y aquí hace falta
 * contar por correo además de por IP, y bloquear solo tras intentos fallidos.
 */
@Injectable()
export class RateLimitService {
  private readonly counters = new Map<string, Counter>();
  private lastSweep = 0;
  /** Reloj; las pruebas lo sustituyen. */
  now: () => number = Date.now;

  /** Cuenta un intento y lanza 429 si se supera el límite. */
  consume(key: string, rule: RateLimitRule): void {
    const counter = this.counter(key, rule);
    counter.count += 1;
    if (counter.count > rule.limit)
      throw new TooManyAttemptsException(counter.resetAt - this.now());
  }

  /** Lanza 429 si la clave ya ha agotado el límite, sin contar un intento más. */
  assertAvailable(key: string, rule: RateLimitRule): void {
    const counter = this.counters.get(key);
    if (counter && counter.resetAt > this.now() && counter.count >= rule.limit) {
      throw new TooManyAttemptsException(counter.resetAt - this.now());
    }
  }

  /** Cuenta un fallo (no lanza: el bloqueo se comprueba con `assertAvailable`). */
  record(key: string, rule: RateLimitRule): void {
    this.counter(key, rule).count += 1;
  }

  reset(key: string): void {
    this.counters.delete(key);
  }

  /** Olvida todos los contadores (pruebas). */
  clear(): void {
    this.counters.clear();
  }

  private counter(key: string, rule: RateLimitRule): Counter {
    const now = this.now();
    this.sweep(now);
    let counter = this.counters.get(key);
    if (!counter || counter.resetAt <= now) {
      counter = { count: 0, resetAt: now + rule.windowMs };
      this.counters.set(key, counter);
    }
    return counter;
  }

  /** Olvida las ventanas vencidas, como mucho una vez por minuto. */
  private sweep(now: number): void {
    if (now - this.lastSweep < MINUTE) return;
    this.lastSweep = now;
    for (const [key, counter] of this.counters) {
      if (counter.resetAt <= now) this.counters.delete(key);
    }
  }
}
