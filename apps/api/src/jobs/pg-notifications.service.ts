import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';
import type { Env } from '../config/env.js';

/** Recibe el contenido del aviso, o null tras reconectar (puede haberse perdido alguno). */
export type NotificationHandler = (payload: string | null) => void;

/** Tiempo de espera antes de reconectar la escucha tras perder la conexión. */
const RECONNECT_MS = 2_000;

/**
 * Avisos entre procesos con LISTEN/NOTIFY de PostgreSQL (la misma base de datos). Sirve para que la
 * API se entere de lo que hacen los procesos worker. Los avisos que se emiten mientras la escucha está
 * desconectada se pierden: quien escucha debe poder recuperar el estado de la base de datos.
 */
@Injectable()
export class PgNotifications implements OnApplicationShutdown {
  private readonly logger = new Logger(PgNotifications.name);
  private readonly connectionString: string;
  private readonly handlers = new Map<string, Set<NotificationHandler>>();
  /** Conexión dedicada a escuchar (no puede ser del pool). */
  private listener?: Promise<pg.Client>;
  /** Conexión para emitir, creada al primer aviso. */
  private sender?: Promise<pg.Client>;
  private closed = false;

  constructor(config: ConfigService<Env, true>) {
    this.connectionString = config.get('DATABASE_URL', { infer: true });
  }

  async notify(channel: string, payload: string): Promise<void> {
    this.sender ??= this.connect((error) => {
      this.logger.warn(`Conexión de avisos perdida: ${error.message}`);
      this.sender = undefined;
    });
    try {
      const client = await this.sender;
      await client.query('SELECT pg_notify($1, $2)', [channel, payload]);
    } catch (error) {
      this.sender = undefined;
      throw error;
    }
  }

  /** Escucha un canal. Devuelve la función que deja de escucharlo. */
  async listen(channel: string, handler: NotificationHandler): Promise<() => void> {
    if (!this.handlers.has(channel)) {
      const client = await this.ensureListener();
      await client.query(`LISTEN ${pg.escapeIdentifier(channel)}`);
    }
    const channelHandlers = this.handlers.get(channel) ?? new Set<NotificationHandler>();
    this.handlers.set(channel, channelHandlers);
    channelHandlers.add(handler);
    return () => channelHandlers.delete(handler);
  }

  async onApplicationShutdown(): Promise<void> {
    this.closed = true;
    const clients = await Promise.allSettled([this.listener, this.sender]);
    for (const result of clients) {
      if (result.status === 'fulfilled' && result.value) await result.value.end().catch(() => {});
    }
  }

  private ensureListener(): Promise<pg.Client> {
    this.listener ??= this.connect((error) => this.reconnectListener(error)).then(
      (client) => {
        client.on('notification', ({ channel, payload }) => {
          for (const handler of this.handlers.get(channel) ?? []) {
            this.deliver(channel, handler, payload ?? '');
          }
        });
        return client;
      },
      (error: unknown) => {
        this.listener = undefined;
        throw error;
      },
    );
    return this.listener;
  }

  private deliver(channel: string, handler: NotificationHandler, payload: string | null): void {
    try {
      handler(payload);
    } catch (error) {
      this.logger.error(`Aviso de ${channel}`, (error as Error).stack);
    }
  }

  private reconnectListener(error: Error): void {
    this.listener = undefined;
    if (this.closed) return;
    this.logger.warn(`Escucha de avisos perdida (${error.message}); se reconecta`);
    setTimeout(() => {
      if (this.closed || this.handlers.size === 0) return;
      this.ensureListener()
        .then(async (client) => {
          for (const channel of this.handlers.keys()) {
            await client.query(`LISTEN ${pg.escapeIdentifier(channel)}`);
          }
          this.logger.log('Escucha de avisos restablecida');
          for (const [channel, handlers] of this.handlers) {
            for (const handler of handlers) this.deliver(channel, handler, null);
          }
        })
        .catch((reason: unknown) => this.reconnectListener(reason as Error));
    }, RECONNECT_MS).unref();
  }

  private async connect(onLost: (error: Error) => void): Promise<pg.Client> {
    const client = new pg.Client({
      connectionString: this.connectionString,
      application_name: 'docunex-avisos',
    });
    // Los fallos al conectar llegan por el rechazo de `connect`; después, por estos eventos.
    let connected = false;
    let lost = false;
    const lose = (error: Error) => {
      if (!connected || lost || this.closed) return;
      lost = true;
      client.end().catch(() => {});
      onLost(error);
    };
    client.on('error', lose);
    client.on('end', () => lose(new Error('conexión cerrada')));
    try {
      await client.connect();
    } catch (error) {
      client.end().catch(() => {});
      throw error;
    }
    connected = true;
    return client;
  }
}
