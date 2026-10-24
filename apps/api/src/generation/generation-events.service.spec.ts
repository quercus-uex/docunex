import type { PackageSummaryDto } from '@docunex/shared';
import type { ConfigService } from '@nestjs/config';
import { firstValueFrom, take, toArray } from 'rxjs';
import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { NotificationHandler, PgNotifications } from '../jobs/pg-notifications.service.js';
import { GENERATION_CHANNEL, GenerationEvents } from './generation-events.service.js';
import type { Package } from './package.entity.js';

/** LISTEN/NOTIFY en memoria, compartido por los "procesos" de la prueba. */
class FakeBus {
  readonly handlers = new Set<NotificationHandler>();
  readonly sent: string[] = [];

  forProcess(): PgNotifications {
    return {
      notify: async (channel: string, payload: string) => {
        expect(channel).toBe(GENERATION_CHANNEL);
        this.sent.push(payload);
        // Como PostgreSQL: se entrega después, a todos los que escuchan (también a quien lo envía).
        setTimeout(() => this.deliver(payload));
      },
      listen: async (_channel: string, handler: NotificationHandler) => {
        this.handlers.add(handler);
        return () => this.handlers.delete(handler);
      },
    } as unknown as PgNotifications;
  }

  deliver(payload: string | null): void {
    for (const handler of this.handlers) handler(payload);
  }
}

/** Expedientes "en la base de datos". */
function fakeRepository(rows: Map<string, Partial<Package>>) {
  const findOne = vi.fn(async ({ where }: { where: { id: string } }) => {
    const row = rows.get(where.id);
    return row
      ? ({ createdAt: new Date(0), finishedAt: null, files: [], ...row } as Package)
      : null;
  });
  return { repository: { findOne } as unknown as Repository<Package>, findOne };
}

function createEvents(
  role: Env['PROCESS_ROLE'],
  bus: FakeBus,
  rows = new Map<string, Partial<Package>>(),
) {
  const config = { get: () => role } as unknown as ConfigService<Env, true>;
  const { repository, findOne } = fakeRepository(rows);
  const events = new GenerationEvents(config, bus.forProcess(), repository);
  return { events, findOne, ready: events.onApplicationBootstrap() };
}

const summary = (id: string, status: PackageSummaryDto['status'], progress: string | null) =>
  ({ id, status, progress }) as PackageSummaryDto;

describe('GenerationEvents', () => {
  it('en un solo proceso, entrega los avisos directamente y una sola vez', async () => {
    const bus = new FakeBus();
    const { events, findOne, ready } = createEvents('all', bus);
    await ready;
    const received = firstValueFrom(events.of('p1').pipe(take(2), toArray()));
    events.emit(summary('p1', 'running', 'Preparando'));
    events.emit(summary('p1', 'done', null));
    expect((await received).map((pkg) => pkg.status)).toEqual(['running', 'done']);
    // Sus propios avisos le llegan por NOTIFY, pero los ignora.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(bus.sent).toHaveLength(2);
    expect(findOne).not.toHaveBeenCalled();
  });

  it('la API recibe el progreso que emite un worker (releyéndolo de la base de datos)', async () => {
    const bus = new FakeBus();
    const rows = new Map<string, Partial<Package>>();
    const worker = createEvents('worker', bus);
    const api = createEvents('api', bus, rows);
    await Promise.all([worker.ready, api.ready]);
    // El worker no escucha: solo la API.
    expect(bus.handlers.size).toBe(1);

    const received = firstValueFrom(api.events.of('p1').pipe(take(2), toArray()));
    rows.set('p1', { id: 'p1', status: 'running', progress: 'Componiendo' });
    worker.events.emit(summary('p1', 'running', 'Componiendo'));
    await vi.waitFor(() => expect(api.findOne).toHaveBeenCalledTimes(1));
    rows.set('p1', { id: 'p1', status: 'done', progress: null });
    worker.events.emit(summary('p1', 'done', null));

    const [first, last] = await received;
    expect(first).toMatchObject({ id: 'p1', status: 'running', progress: 'Componiendo' });
    expect(last).toMatchObject({ id: 'p1', status: 'done', files: [] });
    // Sin la copia de los datos, que puede ser grande.
    const [query] = api.findOne.mock.calls[0]! as unknown as [{ select: object }];
    expect(query.select).toHaveProperty('status', true);
    expect(query.select).not.toHaveProperty('snapshot');
  });

  it('solo relee los expedientes que alguien sigue', async () => {
    const bus = new FakeBus();
    const worker = createEvents('worker', bus);
    const api = createEvents('api', bus, new Map([['p2', { id: 'p2', status: 'running' }]]));
    await api.ready;
    worker.events.emit(summary('p2', 'running', 'Componiendo'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(api.findOne).not.toHaveBeenCalled();

    // Al cerrar la suscripción deja de releerlo.
    const subscription = api.events.of('p2').subscribe();
    subscription.unsubscribe();
    worker.events.emit(summary('p2', 'done', null));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(api.findOne).not.toHaveBeenCalled();
  });

  it('tras reconectar la escucha relee los expedientes seguidos', async () => {
    const bus = new FakeBus();
    const api = createEvents('api', bus, new Map([['p3', { id: 'p3', status: 'done' }]]));
    await api.ready;
    const received = firstValueFrom(api.events.of('p3'));
    bus.deliver(null);
    expect(await received).toMatchObject({ id: 'p3', status: 'done' });
  });

  it('ignora avisos mal formados', async () => {
    const bus = new FakeBus();
    const api = createEvents('api', bus);
    await api.ready;
    api.events.of('p4').subscribe();
    expect(() => bus.deliver('no es json')).not.toThrow();
    expect(api.findOne).not.toHaveBeenCalled();
  });
});
