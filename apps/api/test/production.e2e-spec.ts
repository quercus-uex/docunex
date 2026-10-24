import type { DocumentDto, UploadResult } from '@docunex/shared';
import { ConfigService } from '@nestjs/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Env } from '../src/config/env.js';
import { PgNotifications } from '../src/jobs/pg-notifications.service.js';
import { isEncrypted } from '../src/storage/encryption.js';
import { createTestApp, loginAs, type TestApp, waitFor } from './support/app.js';
import { makeTextPdf } from './support/fixtures.js';

describe('Preparación para producción (e2e)', () => {
  let app: TestApp;
  let agent: TestAgent;
  let storageDir: string;

  beforeAll(async () => {
    app = await createTestApp();
    agent = await loginAs(app, 'cifrado@example.com');
    storageDir = app.get<ConfigService<Env, true>>(ConfigService).get('STORAGE_DIR');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('guarda cifrados el original y el PDF normalizado, y los sirve descifrados', async () => {
    const original = await makeTextPdf(
      'Certificado con datos personales: IBAN ES9121000418450200051332',
    );
    const { body } = await agent
      .post('/api/documents')
      .attach('files', original, 'certificado.pdf')
      .expect(201);
    const [result] = body as UploadResult[];
    if (result?.status !== 'created') throw new Error('No se ha subido');
    const document = await waitFor(async () => {
      const { body: current } = await agent.get(`/api/documents/${result.document.id}`);
      return (current as DocumentDto).status === 'processing'
        ? undefined
        : (current as DocumentDto);
    });
    expect(document.status).toBe('ready');

    const files = (await readdir(storageDir, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name));
    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const file of files) {
      const data = await readFile(file);
      expect(isEncrypted(data), file).toBe(true);
      expect(data.includes('ES9121000418450200051332')).toBe(false);
    }

    const download = await agent
      .get(`/api/documents/${document.id}/file?variant=original`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(Number(download.headers['content-length'])).toBe(original.length);
    expect((download.body as Buffer).equals(original)).toBe(true);
  });

  it('envía las cabeceras de seguridad', async () => {
    const response = await agent.get('/api/health').expect(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('limita el tamaño de los cuerpos JSON', async () => {
    await agent
      .patch('/api/profile')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ firstName: 'x'.repeat(2 * 1024 * 1024) }))
      .expect(413);
  });

  it('LISTEN/NOTIFY entre dos conexiones (avisos entre procesos)', async () => {
    const config = app.get<ConfigService<Env, true>>(ConfigService);
    const api = new PgNotifications(config);
    const worker = new PgNotifications(config);
    try {
      const received: (string | null)[] = [];
      await api.listen('docunex_prueba', (payload) => received.push(payload));
      await worker.notify('docunex_prueba', '{"id":"p1"}');
      await worker.notify('otro_canal', 'no');
      await worker.notify('docunex_prueba', '{"id":"p2"}');
      await waitFor(async () => (received.length === 2 ? true : undefined));
      expect(received).toEqual(['{"id":"p1"}', '{"id":"p2"}']);
    } finally {
      await api.onApplicationShutdown();
      await worker.onApplicationShutdown();
    }
  });
});
