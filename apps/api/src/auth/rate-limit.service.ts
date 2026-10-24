import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

export interface RateLimitRule {
  /** Intentos permitidos en la ventana. */
  limit: number;
  windowMs: number;
  /**
   * Solo para fallos (`record`/`assertAvailable`): al llegar al límite, en vez de bloquear hasta el
   * final de la ventana, bloquea este tiempo desde el último fallo. Mientras la ventana siga abierta,
   * cada fallo más vuelve a bloquear: el ritmo baja a un intento por `lockMs`.
   */
  lockMs?: number;
}

interface Counter {
  count: number;
  resetAt: number;
  /** Momento del último intento contado. */
  lastAt: number;
}

const MINUTE = 60_000;

/**
 * Límites de las rutas de acceso. En la UEx mucha gente sale por la misma IP (NAT del campus,
 * eduroam), así que los límites solo por IP son holgados y el bloqueo por fallos se lleva por IP y
 * correo a la vez: nadie bloquea a toda la universidad ni la cuenta de otro desde su IP.
 */
export const RATE_LIMITS = {
  /** Cualquier petición a login, registro, recuperación… desde una IP. */
  perIp: { limit: 120, windowMs: MINUTE },
  /** Intentos de contraseña de un mismo correo desde una misma IP. */
  loginPerIpEmail: { limit: 5, windowMs: MINUTE },
  /** Correos enviados a una misma dirección (confirmación, recuperación): evita inundarla. */
  mailPerEmail: { limit: 3, windowMs: 15 * MINUTE },
  /** Bloqueo tras muchos fallos con un mismo correo desde una misma IP. Un acierto lo borra. */
  failuresPerIpEmail: { limit: 10, windowMs: 15 * MINUTE },
  /**
   * Fallos con un mismo correo desde cualquier IP (ataque repartido): tras 20, un intento cada
   * 5 minutos. Bloqueo corto para que quien lo provoque no deje fuera al titular mucho tiempo.
   */
  failuresPerEmail: { limit: 20, windowMs: 15 * MINUTE, lockMs: 5 * MINUTE },
  /** Fallos desde una misma IP con cualquier correo (probar contraseñas de muchos correos). */
  failuresPerIp: { limit: 300, windowMs: 15 * MINUTE },
} satisfies Record<string, RateLimitRule>;

/** Claves de los contadores de intentos de contraseña. */
const passwordKeys = {
  attemptsPerIpEmail: (ip: string, email: string) => `password:ip-email:${ip}:${email}`,
  failuresPerIpEmail: (ip: string, email: string) => `password-failures:ip-email:${ip}:${email}`,
  failuresPerEmail: (email: string) => `password-failures:email:${email}`,
  failuresPerIp: (ip: string) => `password-failures:ip:${ip}`,
};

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
    counter.lastAt = this.now();
    if (counter.count > rule.limit)
      throw new TooManyAttemptsException(counter.resetAt - this.now());
  }

  /** Lanza 429 si la clave ya ha agotado el límite, sin contar un intento más. */
  assertAvailable(key: string, rule: RateLimitRule): void {
    const counter = this.counters.get(key);
    const now = this.now();
    if (!counter || counter.resetAt <= now || counter.count < rule.limit) return;
    const until = rule.lockMs
      ? Math.min(counter.lastAt + rule.lockMs, counter.resetAt)
      : counter.resetAt;
    if (until > now) throw new TooManyAttemptsException(until - now);
  }

  /** Cuenta un fallo (no lanza: el bloqueo se comprueba con `assertAvailable`). */
  record(key: string, rule: RateLimitRule): void {
    const counter = this.counter(key, rule);
    counter.count += 1;
    counter.lastAt = this.now();
  }

  reset(key: string): void {
    this.counters.delete(key);
  }

  /**
   * Antes de comprobar la contraseña de `email` desde `ip` (inicio de sesión, confirmación del
   * correo): lanza 429 si hay bloqueo por fallos y cuenta el intento.
   */
  beforePasswordAttempt(ip: string, email: string): void {
    this.assertAvailable(
      passwordKeys.failuresPerIpEmail(ip, email),
      RATE_LIMITS.failuresPerIpEmail,
    );
    this.assertAvailable(passwordKeys.failuresPerEmail(email), RATE_LIMITS.failuresPerEmail);
    this.assertAvailable(passwordKeys.failuresPerIp(ip), RATE_LIMITS.failuresPerIp);
    this.consumePasswordAttempt(ip, email);
  }

  /** Cuenta un intento de contraseña de `email` desde `ip` (unos pocos por minuto). */
  consumePasswordAttempt(ip: string, email: string): void {
    this.consume(passwordKeys.attemptsPerIpEmail(ip, email), RATE_LIMITS.loginPerIpEmail);
  }

  /** Contraseña incorrecta: cuenta el fallo en cada contador. */
  passwordFailed(ip: string, email: string): void {
    this.record(passwordKeys.failuresPerIpEmail(ip, email), RATE_LIMITS.failuresPerIpEmail);
    this.record(passwordKeys.failuresPerEmail(email), RATE_LIMITS.failuresPerEmail);
    this.record(passwordKeys.failuresPerIp(ip), RATE_LIMITS.failuresPerIp);
  }

  /**
   * Contraseña correcta: olvida los fallos de ese correo desde esa IP. Los del correo desde
   * cualquier IP siguen contando (si no, un acierto del titular reabriría un ataque repartido).
   */
  passwordSucceeded(ip: string, email: string): void {
    this.reset(passwordKeys.failuresPerIpEmail(ip, email));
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
      counter = { count: 0, resetAt: now + rule.windowMs, lastAt: now };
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
