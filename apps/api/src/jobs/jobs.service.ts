import {
  type BeforeApplicationShutdown,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PgBoss } from 'pg-boss';
import type { Env } from '../config/env.js';
import { runsJobs } from '../config/process-role.js';

export interface WorkerOptions {
  /** Trabajos de esta cola que se procesan a la vez en este proceso. */
  concurrency?: number;
}

/** Estados de pg-boss de un trabajo que aún no ha terminado. */
const PENDING_STATES = new Set(['created', 'retry', 'active']);

/**
 * Mensaje para lo que se quedó a medias porque el proceso que lo hacía se paró (un reinicio, falta de
 * memoria…). Se puede volver a intentar.
 */
export const INTERRUPTED_MESSAGE = 'Se interrumpió el proceso; vuelve a intentarlo.';

/**
 * Lo que lleva este tiempo sin cambiar y no tiene trabajo pendiente en la cola se da por
 * interrumpido. El margen evita tocar lo que se acaba de crear y aún no está en la cola.
 */
export const STALE_AFTER_MS = 5 * 60_000;

/** Cada cuánto se buscan trabajos interrumpidos (por si un proceso muere y no se reinicia). */
export const RECOVERY_INTERVAL_MS = 10 * 60_000;

/** Cola de trabajos (pg-boss) sobre la misma base de datos PostgreSQL. */
@Injectable()
export class JobsService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(JobsService.name);
  private readonly boss: PgBoss;
  private started?: Promise<unknown>;
  private readonly queues = new Map<string, Promise<void>>();
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly stopTimeoutMs: number;
  /**
   * Si este proceso procesa trabajos (`PROCESS_ROLE` distinto de `api`). Las tareas de arranque que
   * recorren datos (p. ej. completar análisis antiguos) deben comprobarlo también.
   */
  readonly processesJobs: boolean;

  constructor(config: ConfigService<Env, true>) {
    this.processesJobs = runsJobs(config.get('PROCESS_ROLE', { infer: true }));
    this.stopTimeoutMs = (config.get('JOBS_STOP_TIMEOUT_SECONDS', { infer: true }) ?? 110) * 1000;
    this.boss = new PgBoss({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      schema: 'pgboss',
      // Los workers reciben los trabajos nuevos al instante en lugar de esperar al siguiente sondeo.
      useListenNotify: true,
    });
    this.boss.on('error', (error) => this.logger.error(error.message, error.stack));
  }

  // Se arranca en onModuleInit para que esté lista antes de que los módulos registren sus workers
  // en onApplicationBootstrap.
  onModuleInit(): void {
    this.started = this.boss.start().then(() => this.logger.log('Cola de trabajos iniciada'));
  }

  /**
   * Se para antes que el resto (beforeApplicationShutdown), con la base de datos aún abierta, para
   * que los trabajos en curso puedan terminar. Pasado `JOBS_STOP_TIMEOUT_SECONDS`, pg-boss da por
   * fallidos los que sigan en marcha y la limpieza del siguiente arranque los marca como
   * interrumpidos.
   */
  async beforeApplicationShutdown(): Promise<void> {
    for (const timer of this.timers.splice(0)) clearInterval(timer);
    if (this.started) await this.boss.stop({ graceful: true, timeout: this.stopTimeoutMs });
  }

  async send<T extends object>(queue: string, data: T): Promise<void> {
    await this.ensureQueue(queue);
    await this.boss.send(queue, data);
  }

  /**
   * Registra el procesador de una cola. Los fallos no se reintentan: el procesador debe capturar
   * sus errores y dejar constancia de ellos (p. ej. en el estado de la entidad). En un proceso solo
   * de API (`PROCESS_ROLE=api`) no hace nada: los trabajos los procesan los workers.
   */
  async work<T extends object>(
    queue: string,
    handler: (data: T) => Promise<void>,
    { concurrency = 1 }: WorkerOptions = {},
  ): Promise<void> {
    if (!this.processesJobs) return;
    await this.ensureQueue(queue);
    await this.boss.work<T>(queue, { localConcurrency: concurrency }, async (jobs) => {
      for (const job of jobs) await handler(job.data);
    });
  }

  /**
   * Si queda en la cola algún trabajo con estos datos sin terminar (en espera o en marcha). Un
   * trabajo cuyo proceso murió sigue «en marcha» hasta que pg-boss lo da por caducado (15 min).
   */
  async hasPendingJob(queue: string, data: object): Promise<boolean> {
    await this.ensureQueue(queue);
    const jobs = await this.boss.findJobs(queue, { data });
    return jobs.some((job) => PENDING_STATES.has(job.state));
  }

  /**
   * Ejecuta `task` ahora y cada `intervalMs`, solo en los procesos que hacen trabajos. Una ejecución
   * no empieza mientras siga la anterior; los errores se registran y no paran la repetición.
   */
  every(name: string, intervalMs: number, task: () => Promise<unknown>): void {
    if (!this.processesJobs) return;
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try {
        await task();
      } catch (error) {
        this.logger.error(name, (error as Error).stack);
      } finally {
        running = false;
      }
    };
    void run();
    const timer = setInterval(() => void run(), intervalMs);
    timer.unref();
    this.timers.push(timer);
  }

  private ensureQueue(queue: string): Promise<void> {
    let ready = this.queues.get(queue);
    if (!ready) {
      ready = (async () => {
        await this.started;
        await this.boss.createQueue(queue, { notify: true, retryLimit: 0 });
      })();
      this.queues.set(queue, ready);
    }
    return ready;
  }
}
