import {
  type DocumentDto,
  MERIT_EXAMPLES,
  type PositionDto,
  type ProcedureDto,
  type UploadResult,
} from '@docunex/shared';
import { ConfigService } from '@nestjs/config';
import { stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../src/auth/auth.service.js';
import type { Env } from '../src/config/env.js';
import { PackageFile } from '../src/generation/package-file.entity.js';
import { Package } from '../src/generation/package.entity.js';
import { StorageService } from '../src/storage/storage.service.js';
import { UsersService } from '../src/users/users.service.js';
import { createTestApp, loginAs, type TestApp, waitFor } from './support/app.js';
import { makePdf } from './support/fixtures.js';
import { readZip } from './support/zip.js';

const PASSWORD = 'contraseña-de-prueba';

/** Respuesta binaria de supertest como Buffer. */
function binary(agent: TestAgent, url: string) {
  return agent
    .get(url)
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    });
}

/** Tablas con datos de un usuario y cuántas filas tiene en cada una. */
async function rowsOf(dataSource: DataSource, userId: string): Promise<Record<string, number>> {
  const tables: { table_name: string }[] = await dataSource.query(
    `SELECT table_name FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name = 'user_id' ORDER BY table_name`,
  );
  const counts: Record<string, number> = {};
  for (const { table_name: table } of tables) {
    const [{ count }] = await dataSource.query(
      `SELECT count(*)::int AS count FROM "${table}" WHERE user_id = $1`,
      [userId],
    );
    counts[table] = count as number;
  }
  return counts;
}

describe('Tu cuenta: exportar y borrar (e2e)', () => {
  let app: TestApp;
  let agent: TestAgent;
  let userId: string;
  let otherId: string;
  const documents: DocumentDto[] = [];
  let procedure: ProcedureDto;
  let pkg: Package;
  const storageKeys: string[] = [];

  async function upload(label: string, filename: string): Promise<DocumentDto> {
    const { body } = await agent
      .post('/api/documents')
      .field('kind', 'identity')
      .attach('files', await makePdf(1, label), filename)
      .expect(201);
    const [result] = body as UploadResult[];
    if (result?.status !== 'created') throw new Error(`No se subió ${label}`);
    return waitFor(async () => {
      const { body: document } = await agent.get(`/api/documents/${result.document.id}`);
      return (document as DocumentDto).status === 'ready' ? (document as DocumentDto) : undefined;
    });
  }

  beforeAll(async () => {
    app = await createTestApp();
    agent = await loginAs(app, 'ana@unex.es');
    userId = (await agent.get('/api/auth/me').expect(200)).body.id;

    documents.push(await upload('DNI', 'escaneo-dni.pdf'));
    documents.push(await upload('Titulo', 'titulo.pdf'));
    // Los dos con el mismo nombre legible: en el ZIP uno no debe pisar al otro.
    for (const [index, document] of documents.entries()) {
      const { body: renamed } = await agent
        .patch(`/api/documents/${document.id}`)
        .send({ name: 'DNI' })
        .expect(200);
      documents[index] = renamed as DocumentDto;
    }

    await agent
      .put('/api/profile')
      .send({
        lastNames: 'García López',
        firstName: 'Ana',
        dni: '12345678Z',
        birthDate: null,
        address: null,
        postalCode: null,
        city: null,
        province: null,
        email: null,
        phone: null,
        degree: null,
        idDocumentId: documents[0]!.id,
        degreeVerifications: [{ degreeName: 'Grado en Física', code: 'ABC-123' }],
      })
      .expect(200);
    await agent
      .post('/api/merits')
      .send({
        type: 'article',
        data: MERIT_EXAMPLES.article,
        notes: 'Nota interna',
        documentIds: [documents[1]!.id],
      })
      .expect(201);
    const { body: position } = await agent
      .post('/api/positions')
      .send({
        code: 'IN123456',
        resolutionDate: null,
        title: 'Investigador',
        area: null,
        deadline: null,
        notes: null,
      })
      .expect(201);
    ({ body: procedure } = await agent
      .post('/api/procedures')
      .send({ kind: 'contract_formalization', positionId: (position as PositionDto).id })
      .expect(201));
    await agent
      .put(`/api/procedures/${procedure.id}/documents/identity`)
      .send({ documentIds: [documents[0]!.id] })
      .expect(200);

    // Un expediente generado (sin pasar por la generación, que aquí no interesa).
    const dataSource = app.get(DataSource);
    pkg = await dataSource.getRepository(Package).save({
      userId,
      procedureId: procedure.id,
      version: 1,
      status: 'done',
    });
    const fileKey = `${userId}/packages/${pkg.id}/0.pdf`;
    await app.get(StorageService).put(fileKey, await makePdf(2, 'Solicitud'));
    await dataSource.getRepository(PackageFile).save({
      packageId: pkg.id,
      index: 0,
      filename: '01 Solicitud de formalización.pdf',
      role: 'main',
      storageKey: fileKey,
      size: 1000,
      pageCount: 2,
    });

    const keys: { original_key: string; pdf_key: string | null }[] = await dataSource.query(
      'SELECT original_key, pdf_key FROM documents WHERE user_id = $1',
      [userId],
    );
    storageKeys.push(
      fileKey,
      ...keys.flatMap((row) => [row.original_key, row.pdf_key ?? []].flat()),
    );

    // Otro usuario, que no debe verse afectado.
    const other = await loginAs(app, 'luis@unex.es');
    otherId = (await other.get('/api/auth/me').expect(200)).body.id;
    await other
      .post('/api/positions')
      .send({
        code: 'IN000001',
        resolutionDate: null,
        title: null,
        area: null,
        deadline: null,
        notes: null,
      })
      .expect(201);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/account describe la cuenta', async () => {
    const { body } = await agent.get('/api/account').expect(200);
    expect(body).toEqual({
      email: 'ana@unex.es',
      createdAt: expect.any(String),
      hasPassword: true,
      hasSso: false,
    });
    await request(app.getHttpServer()).get('/api/account').expect(401);
  });

  it('exporta todos los datos y ficheros en un ZIP con nombres legibles', async () => {
    const { body, headers } = await binary(agent, '/api/account/export').expect(200);
    expect(headers['content-type']).toBe('application/zip');
    expect(headers['content-disposition']).toMatch(
      /^attachment; filename="DocUNEx - mis datos \d{4}-\d{2}-\d{2}\.zip"/,
    );

    const zip = readZip(body as Buffer);
    expect([...zip.keys()].sort()).toEqual([
      'datos.json',
      'documentos/DNI (2).pdf',
      'documentos/DNI.pdf',
      'expedientes/Contratación IN123456 v1/01 Solicitud de formalización.pdf',
    ]);
    for (const [name, data] of zip) {
      if (name.endsWith('.pdf')) expect(data.subarray(0, 5).toString()).toBe('%PDF-');
    }

    const data = JSON.parse(zip.get('datos.json')!.toString('utf8'));
    expect(data.cuenta).toMatchObject({ email: 'ana@unex.es', inicioDeSesionUnico: false });
    expect(data.perfil).toMatchObject({ firstName: 'Ana', dni: '12345678Z' });
    expect(data.verificacionesDeTitulo).toEqual([
      expect.objectContaining({ degreeName: 'Grado en Física', code: 'ABC-123' }),
    ]);
    expect(data.meritos).toEqual([
      expect.objectContaining({ type: 'article', notes: 'Nota interna' }),
    ]);
    expect(data.plazas).toEqual([expect.objectContaining({ code: 'IN123456' })]);
    expect(data.tramites).toEqual([
      expect.objectContaining({
        kind: 'contract_formalization',
        documents: [expect.objectContaining({ slot: 'identity', documentId: documents[0]!.id })],
      }),
    ]);
    expect(data.documentos.map((d: { ficheroEnElZip: string }) => d.ficheroEnElZip).sort()).toEqual(
      ['documentos/DNI (2).pdf', 'documentos/DNI.pdf'],
    );
    expect(data.expedientes[0].files[0]).toMatchObject({
      filename: '01 Solicitud de formalización.pdf',
      ficheroEnElZip: 'expedientes/Contratación IN123456 v1/01 Solicitud de formalización.pdf',
    });

    // Nada interno: ni claves del almacén, ni credenciales, ni datos de otros usuarios.
    const text = zip.get('datos.json')!.toString('utf8');
    for (const hidden of [
      'originalKey',
      'pdfKey',
      'storageKey',
      'passwordHash',
      'userId',
      userId,
    ]) {
      expect(text).not.toContain(hidden);
    }
    expect(text).not.toContain('IN000001');
  });

  it('pide la contraseña para borrar la cuenta', async () => {
    const { body } = await agent
      .delete('/api/account')
      .send({ confirmation: 'no-es-mi-contraseña' })
      .expect(400);
    expect(body.issues).toEqual([
      { path: 'confirmation', message: 'La contraseña no es correcta' },
    ]);
    await agent.get('/api/auth/me').expect(200);
  });

  it('borra la cuenta, todas sus filas y sus ficheros, y cierra la sesión', async () => {
    const dataSource = app.get(DataSource);
    const before = await rowsOf(dataSource, userId);
    expect(before).toMatchObject({
      documents: 2,
      merits: 1,
      positions: 1,
      procedures: 1,
      packages: 1,
      profiles: 1,
    });

    // Ficheros que no apunta ninguna tabla: de un trabajo a medias y un temporal.
    const storage = app.get(StorageService);
    const storageDir = app.get<ConfigService<Env, true>>(ConfigService).get('STORAGE_DIR', {
      infer: true,
    });
    await storage.put(`${userId}/packages/a-medias/0.pdf`, Buffer.from('a medias'));
    await writeFile(path.join(storageDir, userId, 'pdf', 'x.pdf.1234.tmp'), 'temporal');
    await storage.put(`${otherId}/pdf/otro.pdf`, Buffer.from('del otro usuario'));

    const response = await agent
      .delete('/api/account')
      .send({ confirmation: PASSWORD })
      .expect(204);
    expect(String(response.headers['set-cookie'])).toMatch(/docunex_session=;/);
    await agent.get('/api/auth/me').expect(401);

    const after = await rowsOf(dataSource, userId);
    expect(Object.values(after).every((count) => count === 0)).toBe(true);
    expect(await app.get(UsersService).findById(userId)).toBeNull();
    const [{ count: links }] = await dataSource.query(
      'SELECT count(*)::int AS count FROM package_files WHERE package_id = $1',
      [pkg.id],
    );
    expect(links).toBe(0);

    expect(storageKeys.length).toBeGreaterThanOrEqual(5);
    for (const key of storageKeys) await expect(storage.read(key)).rejects.toThrow();
    await expect(stat(path.join(storageDir, userId))).rejects.toThrow('ENOENT');
    expect((await storage.read(`${otherId}/pdf/otro.pdf`)).toString()).toBe('del otro usuario');

    // El otro usuario sigue intacto.
    expect(await rowsOf(dataSource, otherId)).toMatchObject({ positions: 1 });
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'ana@unex.es', password: PASSWORD })
      .expect(401);
  });

  describe('inicio de sesión único', () => {
    async function ssoAgent(subject: string, email: string) {
      const auth = app.get(AuthService);
      const token = await auth.signSession(await auth.loginWithSso({ subject, email }));
      return {
        token,
        get: (url: string) =>
          request(app.getHttpServer()).get(url).set('Cookie', `docunex_session=${token}`),
      };
    }

    it('crea una cuenta confirmada y sin contraseña', async () => {
      const session = await ssoAgent('sub-eva', 'eva@unex.es');
      const { body } = await session.get('/api/account').expect(200);
      expect(body).toMatchObject({ email: 'eva@unex.es', hasPassword: false, hasSso: true });
      // Sin contraseña, no se puede cambiar (se crea con «¿Has olvidado tu contraseña?»).
      await request(app.getHttpServer())
        .post('/api/auth/password/change')
        .set('Cookie', `docunex_session=${session.token}`)
        .send({ currentPassword: 'cualquiera', newPassword: 'contraseña-nueva' })
        .expect(400);
      // Vuelve a entrar con la misma cuenta.
      const again = await app
        .get(AuthService)
        .loginWithSso({ subject: 'sub-eva', email: 'eva@unex.es' });
      expect(again.email).toBe('eva@unex.es');
    });

    it('vincula una cuenta confirmada con el mismo correo y conserva su contraseña', async () => {
      await app.get(UsersService).upsertWithPassword('rosa@unex.es', PASSWORD);
      const session = await ssoAgent('sub-rosa', 'rosa@unex.es');
      const { body } = await session.get('/api/account').expect(200);
      expect(body).toMatchObject({ hasPassword: true, hasSso: true });
      await loginAs(app, 'rosa@unex.es');
    });

    it('no vuelve a vincular una cuenta ya vinculada a otra identidad de la UEx', async () => {
      await expect(
        app.get(AuthService).loginWithSso({ subject: 'sub-intruso', email: 'rosa@unex.es' }),
      ).rejects.toMatchObject({ code: 'conflict' });
      // Sigue vinculada a la suya.
      const session = await ssoAgent('sub-rosa', 'rosa@unex.es');
      await session.get('/api/account').expect(200);
    });

    it('al vincular una cuenta sin confirmar, descarta la contraseña que pudo poner otro', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ email: 'pepe@unex.es', password: 'contraseña-ajena' })
        .expect(204);
      const session = await ssoAgent('sub-pepe', 'pepe@unex.es');
      const { body } = await session.get('/api/account').expect(200);
      expect(body).toMatchObject({ hasPassword: false, hasSso: true });
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'pepe@unex.es', password: 'contraseña-ajena' })
        .expect(401);
    });

    it('sin contraseña, se borra la cuenta escribiendo el correo', async () => {
      const session = await ssoAgent('sub-eva', 'eva@unex.es');
      const remove = (confirmation: string) =>
        request(app.getHttpServer())
          .delete('/api/account')
          .set('Cookie', `docunex_session=${session.token}`)
          .send({ confirmation });
      const { body } = await remove('otro@unex.es').expect(400);
      expect(body.issues[0].message).toBe('Escribe tu correo tal como aparece arriba');
      await remove(' Eva@unex.es ').expect(204);
      await session.get('/api/auth/me').expect(401);
    });
  });
});
