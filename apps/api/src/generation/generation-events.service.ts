import type { PackageSummaryDto } from '@docunex/shared';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { defer, filter, finalize, type Observable, Subject } from 'rxjs';
import { Repository } from 'typeorm';
import type { Env } from '../config/env.js';
import { type ProcessRole, servesHttp } from '../config/process-role.js';
import { PgNotifications } from '../jobs/pg-notifications.service.js';
import { Package } from './package.entity.js';
import { toPackageSummary } from './package.mapper.js';

/** Canal de PostgreSQL por el que los workers avisan de los cambios de un expediente. */
export const GENERATION_CHANNEL = 'docunex_generation';

interface GenerationNotice {
  /** Expediente que ha cambiado. */
  id: string;
  /** Proceso que lo emite, para no procesar dos veces los avisos propios. */
  from: string;
}

/**
 * Avisos de progreso de la generación, para el SSE. Dentro del mismo proceso van directamente; entre
 * procesos (worker → API) se avisa con NOTIFY y la API relee el expediente de la base de datos, solo
 * si alguien lo está siguiendo. El aviso lleva únicamente el identificador: nada de datos personales
 * y nunca supera el límite de tamaño de NOTIFY.
 */
@Injectable()
export class GenerationEvents implements OnApplicationBootstrap {
  private readonly logger = new Logger(GenerationEvents.name);
  private readonly events = new Subject<PackageSummaryDto>();
  private readonly instance = randomUUID();
  private readonly role: ProcessRole;
  /** Suscripciones abiertas por expediente. */
  private readonly watched = new Map<string, number>();
  /** Relecturas en curso por expediente, encadenadas para emitir en orden. */
  private readonly reloads = new Map<string, Promise<void>>();

  constructor(
    config: ConfigService<Env, true>,
    private readonly notifications: PgNotifications,
    @InjectRepository(Package) private readonly packages: Repository<Package>,
  ) {
    this.role = config.get('PROCESS_ROLE', { infer: true });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!servesHttp(this.role)) return;
    await this.notifications.listen(GENERATION_CHANNEL, (payload) => this.received(payload));
  }

  emit(pkg: PackageSummaryDto): void {
    this.events.next(pkg);
    // Siempre: aunque este proceso atienda HTTP, quien sigue el expediente puede estar en otro.
    const notice: GenerationNotice = { id: pkg.id, from: this.instance };
    this.notifications
      .notify(GENERATION_CHANNEL, JSON.stringify(notice))
      .catch((error: unknown) =>
        this.logger.warn(`No se ha podido avisar del expediente ${pkg.id}: ${String(error)}`),
      );
  }

  of(packageId: string): Observable<PackageSummaryDto> {
    return defer(() => {
      this.watched.set(packageId, (this.watched.get(packageId) ?? 0) + 1);
      return this.events.pipe(
        filter((pkg) => pkg.id === packageId),
        finalize(() => {
          const count = (this.watched.get(packageId) ?? 1) - 1;
          if (count > 0) this.watched.set(packageId, count);
          else this.watched.delete(packageId);
        }),
      );
    });
  }

  private received(payload: string | null): void {
    // Tras reconectar la escucha se ha podido perder algún aviso: se releen todos los seguidos.
    if (payload === null) {
      for (const id of this.watched.keys()) this.reload(id);
      return;
    }
    let notice: GenerationNotice;
    try {
      notice = JSON.parse(payload) as GenerationNotice;
    } catch {
      return;
    }
    if (notice.from === this.instance || !this.watched.has(notice.id)) return;
    this.reload(notice.id);
  }

  private reload(id: string): void {
    const previous = this.reloads.get(id) ?? Promise.resolve();
    const next = previous
      .then(async () => {
        if (!this.watched.has(id)) return;
        const pkg = await this.packages.findOne({
          where: { id },
          relations: { files: true },
          order: { files: { index: 'ASC' } },
          // Sin la copia de los datos (`snapshot`), que puede ser grande.
          select: {
            id: true,
            procedureId: true,
            version: true,
            status: true,
            progress: true,
            size: true,
            pageCount: true,
            errors: true,
            warnings: true,
            createdAt: true,
            finishedAt: true,
            files: true,
          },
        });
        if (pkg) this.events.next(toPackageSummary(pkg));
      })
      .catch((error: unknown) =>
        this.logger.warn(`No se ha podido releer el expediente ${id}: ${String(error)}`),
      );
    this.reloads.set(id, next);
    void next.finally(() => {
      if (this.reloads.get(id) === next) this.reloads.delete(id);
    });
  }
}
