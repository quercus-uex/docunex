import type { DocumentDto, UploadResult } from '@docunex/shared';
import { PDFDocument } from 'pdf-lib';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, loginAs, type TestApp, waitFor } from './support/app.js';
import {
  encryptPdf,
  makeJpeg,
  makePdf,
  makePng,
  makeTextImage,
  makeTextPdf,
} from './support/fixtures.js';

type Agent = TestAgent;

async function waitProcessed(agent: Agent, id: string): Promise<DocumentDto> {
  return waitFor(async () => {
    const { body } = await agent.get(`/api/documents/${id}`).expect(200);
    const document = body as DocumentDto;
    return document.status === 'processing' ? undefined : document;
  });
}

/** Informe de vida laboral de prueba, con la fecha y los días de alta indicados. */
function workHistoryText(day: string, days: number): string {
  return `TVLCEAIM INFORME DE VIDA LABORAL De los antecedentes obrantes en la Tesorería General de la Seguridad Social al día ${day} de septiembre de 2026 , resulta que Dña. ANA LÓPEZ GARCÍA, con Número de la Seguridad Social 28/12345678/40, Documento Nacional de Identidad 12345678Z, ha figurado en situación de alta en el Sistema de la Seguridad Social durante un total de ${days} días. Puede comprobar su autenticidad en la Sede Electrónica de la Seguridad Social mediante el Código Electrónico de Autenticidad.`;
}

async function uploadOne(
  agent: Agent,
  data: Buffer,
  filename: string,
  kind?: string,
): Promise<UploadResult> {
  const request = agent.post('/api/documents');
  if (kind) request.field('kind', kind);
  const { body } = await request.attach('files', data, filename).expect(201);
  return (body as UploadResult[])[0]!;
}

function byFilename(results: UploadResult[], filename: string) {
  const result = results.find((item) => item.filename === filename);
  if (!result) throw new Error(`Sin resultado para ${filename}`);
  return result;
}

describe('Documentos (e2e)', () => {
  let app: TestApp;
  let agent: Agent;
  let results: UploadResult[];
  // pdf-lib incrusta la fecha de creación: para probar duplicados hay que reenviar los mismos bytes.
  let gradePdf: Buffer;

  beforeAll(async () => {
    app = await createTestApp();
    agent = await loginAs(app, 'ana@example.com');

    gradePdf = await makePdf(3);
    const response = await agent
      .post('/api/documents')
      .attach('files', gradePdf, 'Título de grado.pdf')
      .attach(
        'files',
        encryptPdf(await makePdf(2), { ownerPassword: 'propietario' }),
        'cifrado.pdf',
      )
      .attach(
        'files',
        encryptPdf(await makePdf(1), { ownerPassword: 'propietario', userPassword: 'usuario' }),
        'con-clave.pdf',
      )
      .attach('files', await makeJpeg(1240, 1754), 'escaneo.jpg')
      .attach('files', Buffer.from('solo texto'), 'notas.txt')
      .expect(201);
    results = response.body as UploadResult[];
  });

  afterAll(async () => {
    await app?.close();
  });

  it('acepta PDFs e imágenes y rechaza otros formatos', () => {
    expect(results.map(({ filename, status }) => [filename, status])).toEqual([
      ['Título de grado.pdf', 'created'],
      ['cifrado.pdf', 'created'],
      ['con-clave.pdf', 'created'],
      ['escaneo.jpg', 'created'],
      ['notas.txt', 'rejected'],
    ]);
  });

  it('conserva los nombres con tildes y propone el nombre del documento', () => {
    const result = byFilename(results, 'Título de grado.pdf');
    expect(result.status === 'created' && result.document.name).toBe('Título de grado');
  });

  it('normaliza un PDF normal, uno cifrado solo con clave de propietario y una imagen', async () => {
    for (const [filename, pages] of [
      ['Título de grado.pdf', 3],
      ['cifrado.pdf', 2],
      ['escaneo.jpg', 1],
    ] as const) {
      const result = byFilename(results, filename);
      if (result.status !== 'created') throw new Error(filename);
      const document = await waitProcessed(agent, result.document.id);
      expect(document, filename).toMatchObject({ status: 'ready', pageCount: pages });

      const file = await agent
        .get(`/api/documents/${document.id}/file`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200)
        .expect('Content-Type', 'application/pdf');
      expect((await PDFDocument.load(file.body as Buffer)).getPageCount()).toBe(pages);
    }
  });

  it('marca como error un PDF con contraseña de apertura', async () => {
    const result = byFilename(results, 'con-clave.pdf');
    if (result.status !== 'created') throw new Error('con-clave.pdf');
    const document = await waitProcessed(agent, result.document.id);
    expect(document.status).toBe('error');
    expect(document.errorMessage).toMatch(/contraseña de apertura/);

    // Reprocesar vuelve a fallar igual, pero pasa por "processing".
    await agent.post(`/api/documents/${document.id}/reprocess`).expect(200);
    expect((await waitProcessed(agent, document.id)).status).toBe('error');
  });

  it('no duplica un fichero ya subido', async () => {
    const original = byFilename(results, 'Título de grado.pdf');
    if (original.status !== 'created') throw new Error();
    const before = (await agent.get('/api/documents').expect(200)).body as DocumentDto[];

    const { body } = await agent
      .post('/api/documents')
      .attach('files', gradePdf, 'otra-copia.pdf')
      .expect(201);
    expect(body).toEqual([
      expect.objectContaining({
        status: 'duplicate',
        document: expect.objectContaining({ id: original.document.id }),
      }),
    ]);

    const after = (await agent.get('/api/documents').expect(200)).body as DocumentDto[];
    expect(after).toHaveLength(before.length);
  });

  it('filtra por texto y por tipo', async () => {
    const found = (await agent.get('/api/documents?q=título').expect(200)).body as DocumentDto[];
    expect(found.map((document) => document.originalFilename)).toEqual(['Título de grado.pdf']);
    const none = (await agent.get('/api/documents?kind=degree').expect(200)).body as DocumentDto[];
    expect(none).toEqual([]);
  });

  it('edita nombre, tipo y fecha de emisión', async () => {
    const result = byFilename(results, 'escaneo.jpg');
    if (result.status !== 'created') throw new Error();
    const { body } = await agent
      .patch(`/api/documents/${result.document.id}`)
      .send({ name: 'Certificado de servicios', kind: 'certificate', issuedAt: '2024-05-17' })
      .expect(200);
    expect(body).toMatchObject({
      name: 'Certificado de servicios',
      kind: 'certificate',
      issuedAt: '2024-05-17',
    });

    await agent
      .patch(`/api/documents/${result.document.id}`)
      .send({ kind: 'desconocido' })
      .expect(400);
  });

  it('aísla los documentos de cada usuario', async () => {
    const other = await loginAs(app, 'otra@example.com');
    const result = byFilename(results, 'cifrado.pdf');
    if (result.status !== 'created') throw new Error();

    expect((await other.get('/api/documents').expect(200)).body).toEqual([]);
    await other.get(`/api/documents/${result.document.id}`).expect(404);
    await other.get(`/api/documents/${result.document.id}/file`).expect(404);
    await other.delete(`/api/documents/${result.document.id}`).expect(404);
  });

  it('borra el documento y sus ficheros', async () => {
    const result = byFilename(results, 'cifrado.pdf');
    if (result.status !== 'created') throw new Error();
    await agent.delete(`/api/documents/${result.document.id}`).expect(204);
    await agent.get(`/api/documents/${result.document.id}`).expect(404);

    // Se puede volver a subir: ya no cuenta como duplicado.
    const { body } = await agent
      .post('/api/documents')
      .attach('files', encryptPdf(await makePdf(2), { ownerPassword: 'otra' }), 'cifrado.pdf')
      .expect(201);
    expect((body as UploadResult[])[0].status).toBe('created');
  });

  it('propone el tipo, el nombre y la fecha leídos en el documento', async () => {
    const result = await uploadOne(
      agent,
      await makeTextPdf(workHistoryText('15', 140)),
      'certificado.pdf',
      'certificate',
    );
    if (result.status !== 'created') throw new Error();
    const document = await waitProcessed(agent, result.document.id);
    expect(document).toMatchObject({
      kind: 'certificate',
      name: 'certificado',
      issuedAt: null,
      suggestion: {
        kind: 'work_history',
        name: 'Informe de vida laboral (15/09/2026)',
        issuedAt: '2026-09-15',
      },
      detected: { socialSecurityNumber: '281234567840', idNumber: '12345678Z' },
      newerVersionId: null,
    });

    // Otra descarga del mismo informe lo sustituye, aunque no tengan tipo.
    const newer = await uploadOne(
      agent,
      await makeTextPdf(workHistoryText('29', 152)),
      'certificado (1).pdf',
    );
    if (newer.status !== 'created') throw new Error();
    await waitProcessed(agent, newer.document.id);
    const { body: older } = await agent.get(`/api/documents/${document.id}`).expect(200);
    expect((older as DocumentDto).newerVersionId).toBe(newer.document.id);
    // También en una lista filtrada en la que no está el más reciente.
    const { body: listed } = await agent.get('/api/documents?kind=certificate').expect(200);
    expect((listed as DocumentDto[]).find((item) => item.id === document.id)?.newerVersionId).toBe(
      newer.document.id,
    );

    // Descartar la propuesta la quita para siempre.
    const { body: dismissed } = await agent
      .post(`/api/documents/${newer.document.id}/suggestion/dismiss`)
      .expect(200);
    expect((dismissed as DocumentDto).suggestion).toBeNull();
    const { body: again } = await agent.get(`/api/documents/${newer.document.id}`).expect(200);
    expect((again as DocumentDto).suggestion).toBeNull();

    // Editar el documento (por ejemplo, aceptando la propuesta) también.
    const { body: accepted } = await agent
      .patch(`/api/documents/${document.id}`)
      .send({ kind: 'work_history' })
      .expect(200);
    expect(accepted).toMatchObject({ kind: 'work_history', suggestion: null });
  });

  it('lee con OCR las fotos para proponer el tipo', async () => {
    const result = await uploadOne(
      agent,
      await makeTextImage(['RESOLUCIÓN SOBRE RECONOCIMIENTO DE AFILIACIÓN', 'MUFACE']),
      'IMG_2034.png',
    );
    if (result.status !== 'created') throw new Error();
    const document = await waitProcessed(agent, result.document.id);
    expect(document).toMatchObject({
      status: 'ready',
      kind: 'other',
      suggestion: { kind: 'social_security', name: 'Documento de afiliación a MUFACE' },
    });
  });

  it('pone el tipo indicado a un duplicado que no lo tenía', async () => {
    const data = await makePdf(1, 'Libro');
    const first = await uploadOne(agent, data, 'escaneo-libro.pdf');
    expect(first.status === 'created' && first.document.kind).toBe('other');
    const again = await uploadOne(agent, data, 'escaneo-libro.pdf', 'family_book');
    expect(again).toMatchObject({ status: 'duplicate', document: { kind: 'family_book' } });
    // Si ya tenía un tipo, se respeta.
    const third = await uploadOne(agent, data, 'escaneo-libro.pdf', 'identity');
    expect(third).toMatchObject({ status: 'duplicate', document: { kind: 'family_book' } });
  });

  it('lee la caducidad del DNI y la propone hasta que se confirma', async () => {
    const result = await uploadOne(
      agent,
      await makeTextPdf(
        'ESPAÑA DOCUMENTO NACIONAL DE IDENTIDAD APELLIDOS LÓPEZ GARCÍA NOMBRE ANA SEXO F NACIONALIDAD ESP FECHA DE NACIMIENTO 09 10 1990 VALIDEZ 12 05 2031 DNI 12345678Z',
      ),
      'dni-ana.pdf',
      'identity',
    );
    if (result.status !== 'created') throw new Error();
    const document = await waitProcessed(agent, result.document.id);
    expect(document).toMatchObject({
      kind: 'identity',
      expiresAt: null,
      suggestion: { expiresAt: '2031-05-12' },
      detected: { idNumber: '12345678Z', expiresAt: '2031-05-12' },
    });

    const { body } = await agent
      .patch(`/api/documents/${document.id}`)
      .send({ expiresAt: '2031-05-12' })
      .expect(200);
    expect(body).toMatchObject({
      expiresAt: '2031-05-12',
      suggestion: null,
      detected: { expiresAt: null },
    });
    await agent
      .patch(`/api/documents/${document.id}`)
      .send({ expiresAt: '12/05/2031' })
      .expect(400);
  });

  describe('unir varios ficheros en un documento', () => {
    it('une dos imágenes (anverso y reverso) en un documento de dos páginas', async () => {
      const front = await makeJpeg(856, 540);
      const back = await makePng(860, 544);
      const send = (first: [Buffer, string], second: [Buffer, string]) =>
        agent
          .post('/api/documents')
          .field('combine', 'true')
          .field('kind', 'identity')
          .attach('files', ...first)
          .attach('files', ...second)
          .expect(201);

      const { body } = await send([front, 'DNI anverso.jpg'], [back, 'DNI reverso.png']);
      const results = body as UploadResult[];
      expect(results).toHaveLength(1);
      const [result] = results;
      if (result?.status !== 'created') throw new Error(JSON.stringify(result));
      expect(result.filename).toBe('DNI anverso.pdf');
      expect(result.document).toMatchObject({
        name: 'DNI anverso',
        kind: 'identity',
        originalFilename: 'DNI anverso.pdf',
        originalMime: 'application/pdf',
      });
      const document = await waitProcessed(agent, result.document.id);
      expect(document).toMatchObject({ status: 'ready', pageCount: 2 });

      // Los mismos ficheros en el mismo orden son un duplicado; en otro orden, otro documento.
      const again = (await send([front, 'a.jpg'], [back, 'b.png'])).body as UploadResult[];
      expect(again).toMatchObject([{ status: 'duplicate', document: { id: document.id } }]);
      const reversed = (await send([back, 'b.png'], [front, 'a.jpg'])).body as UploadResult[];
      expect(reversed).toMatchObject([{ status: 'created' }]);
    });

    it('une una imagen y un PDF, en su orden y con el nombre indicado', async () => {
      const { body } = await agent
        .post('/api/documents')
        .field('combine', 'true')
        .field('name', 'Libro de familia')
        .attach('files', await makeJpeg(1240, 1754), 'IMG_0001.jpg')
        .attach('files', await makePdf(3, 'Libro'), 'paginas.pdf')
        .expect(201);
      const [result] = body as UploadResult[];
      if (result?.status !== 'created') throw new Error(JSON.stringify(result));
      expect(result.document).toMatchObject({
        name: 'Libro de familia',
        originalFilename: 'Libro de familia.pdf',
      });
      const document = await waitProcessed(agent, result.document.id);
      expect(document).toMatchObject({ status: 'ready', pageCount: 4 });

      const file = await agent
        .get(`/api/documents/${document.id}/file?variant=original`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200)
        .expect('Content-Type', 'application/pdf');
      const original = await PDFDocument.load(file.body as Buffer);
      // La foto va primero, en una página A4 vertical; después, las del PDF.
      expect(original.getPageCount()).toBe(4);
      expect(Math.round(original.getPage(0).getHeight())).toBe(842);
    });

    it('no une nada si algún fichero no vale y dice cuál', async () => {
      const before = ((await agent.get('/api/documents').expect(200)).body as DocumentDto[]).length;
      const unsupported = await agent
        .post('/api/documents')
        .field('combine', 'true')
        .attach('files', await makeJpeg(400, 300), 'foto.jpg')
        .attach('files', Buffer.from('solo texto'), 'notas.txt')
        .expect(201);
      expect(unsupported.body).toEqual([
        {
          filename: 'foto.pdf',
          status: 'rejected',
          error: expect.stringMatching(/^«notas\.txt»: formato no admitido/),
        },
      ]);

      const locked = await agent
        .post('/api/documents')
        .field('combine', 'true')
        .attach('files', await makeJpeg(400, 301), 'foto.jpg')
        .attach(
          'files',
          encryptPdf(await makePdf(1), { ownerPassword: 'propietario', userPassword: 'usuario' }),
          'con-clave.pdf',
        )
        .expect(201);
      expect(locked.body).toEqual([
        {
          filename: 'foto.pdf',
          status: 'rejected',
          error: expect.stringMatching(/^«con-clave\.pdf»: .*contraseña de apertura/),
        },
      ]);
      const after = ((await agent.get('/api/documents').expect(200)).body as DocumentDto[]).length;
      expect(after).toBe(before);
    });

    it('con un solo fichero lo sube tal cual', async () => {
      const result = await agent
        .post('/api/documents')
        .field('combine', 'true')
        .attach('files', await makeJpeg(500, 400), 'una.jpg')
        .expect(201);
      expect(result.body).toMatchObject([
        {
          status: 'created',
          document: { originalMime: 'image/jpeg', originalFilename: 'una.jpg' },
        },
      ]);
    });
  });

  it('exige al menos un fichero', async () => {
    await agent.post('/api/documents').field('kind', 'other').expect(400);
  });
});
