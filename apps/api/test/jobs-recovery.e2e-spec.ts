import type { DocumentDto, PackageDto, PositionDto, UploadResult } from '@docunex/shared';
import type TestAgent from 'supertest/lib/agent.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DocumentProcessor } from '../src/documents/document-processor.service.js';
import { GenerationProcessor } from '../src/generation/generation.processor.js';
import { Package } from '../src/generation/package.entity.js';
import { INTERRUPTED_MESSAGE, JobsService } from '../src/jobs/jobs.service.js';
import { createTestApp, loginAs, type TestApp, waitFor } from './support/app.js';
import { makePdf } from './support/fixtures.js';

describe('Trabajos interrumpidos (e2e)', () => {
  let app: TestApp;
  let agent: TestAgent;
  let userId: string;
  let procedureId: string;

  /** Hace que la fila parezca llevar una hora sin cambios. */
  async function age(table: 'packages' | 'documents', id: string): Promise<void> {
    await app
      .get(DataSource)
      .query(`UPDATE ${table} SET updated_at = now() - interval '1 hour' WHERE id = $1`, [id]);
  }

  beforeAll(async () => {
    app = await createTestApp();
    agent = await loginAs(app, 'lucia@example.com');
    const { body: me } = await agent.get('/api/auth/me').expect(200);
    userId = (me as { id: string }).id;
    const { body: position } = await agent
      .post('/api/positions')
      .send({
        code: 'IN111111',
        resolutionDate: '2026-07-01',
        title: 'Investigador/a',
        area: null,
        department: null,
        center: null,
        deadline: null,
        notes: null,
      })
      .expect(201);
    const { body: procedure } = await agent
      .post('/api/procedures')
      .send({ kind: 'contract_formalization', positionId: (position as PositionDto).id })
      .expect(201);
    procedureId = (procedure as { id: string }).id;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  it('sabe si queda en la cola un trabajo sin terminar para unos datos', async () => {
    const jobs = app.get(JobsService);
    // Una cola sin procesador: el trabajo se queda en espera.
    await jobs.send('pruebas.pendiente', { documentId: 'a' });
    expect(await jobs.hasPendingJob('pruebas.pendiente', { documentId: 'a' })).toBe(true);
    expect(await jobs.hasPendingJob('pruebas.pendiente', { documentId: 'b' })).toBe(false);
  });

  it('da por fallido un expediente que se quedó generándose y deja generar otro', async () => {
    const packages = app.get(DataSource).getRepository(Package);
    const stuck = await packages.save(
      packages.create({ userId, procedureId, version: 1, status: 'running', progress: 'Uniendo' }),
    );
    const recent = await packages.save(
      packages.create({ userId, procedureId, version: 2, status: 'queued', progress: 'En cola' }),
    );
    await age('packages', stuck.id);

    // Mientras hay uno en marcha no se puede pedir otro.
    await agent.post(`/api/procedures/${procedureId}/packages`).expect(409);

    const processor = app.get(GenerationProcessor);
    expect(await processor.recoverInterrupted()).toBe(1);
    const { body: failed } = await agent.get(`/api/packages/${stuck.id}`).expect(200);
    expect(failed).toMatchObject({
      status: 'failed',
      progress: null,
      errors: [{ code: 'GENERATION_INTERRUPTED', message: INTERRUPTED_MESSAGE }],
    });
    // El reciente aún puede estar entrando en la cola: no se toca.
    expect((await packages.findOneByOrFail({ id: recent.id })).status).toBe('queued');

    await age('packages', recent.id);
    expect(await processor.recoverInterrupted()).toBe(1);
    expect(await processor.recoverInterrupted()).toBe(0);

    const { body: queued } = await agent
      .post(`/api/procedures/${procedureId}/packages`)
      .expect(202);
    const pkg = await waitFor(
      async () => {
        const { body } = await agent.get(`/api/packages/${queued.id}`).expect(200);
        return ['done', 'failed'].includes(body.status) ? (body as PackageDto) : undefined;
      },
      { timeoutMs: 60_000 },
    );
    expect(pkg.version).toBe(3);
  });

  it('pasa a error un documento que se quedó procesándose y deja reprocesarlo', async () => {
    const { body } = await agent
      .post('/api/documents')
      .field('kind', 'identity')
      .attach('files', await makePdf(1, 'DNI'), 'DNI.pdf')
      .expect(201);
    const [result] = body as UploadResult[];
    if (result?.status !== 'created') throw new Error('No se subió el documento');
    const id = result.document.id;
    const status = async () => {
      const { body: document } = await agent.get(`/api/documents/${id}`).expect(200);
      return document as DocumentDto;
    };
    await waitFor(async () => ((await status()).status === 'ready' ? true : undefined));

    await app
      .get(DataSource)
      .query(`UPDATE documents SET status = 'processing' WHERE id = $1`, [id]);
    const processor = app.get(DocumentProcessor);
    // Sin la antigüedad mínima no se toca.
    expect(await processor.recoverInterrupted()).toBe(0);
    await age('documents', id);
    expect(await processor.recoverInterrupted()).toBe(1);
    expect(await status()).toMatchObject({ status: 'error', errorMessage: INTERRUPTED_MESSAGE });

    await agent.post(`/api/documents/${id}/reprocess`).expect(200);
    await waitFor(async () => ((await status()).status === 'ready' ? true : undefined));
  });
});
