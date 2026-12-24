import { MERIT_EXAMPLES, type MeritDto, type MeritImportDto } from '@docunex/shared';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cvnFixture } from './support/cvn-fixture.js';
import { makeCvnPdf } from './support/cvn.js';
import { makePdf } from './support/fixtures.js';
import { createTestApp, loginAs, type TestApp } from './support/app.js';

describe('Importación de méritos desde el CVN (e2e)', () => {
  let app: TestApp;
  let agent: TestAgent;

  beforeAll(async () => {
    app = await createTestApp();
    agent = await loginAs(app, 'ana@example.com');
  });

  afterAll(async () => {
    await app?.close();
  });

  async function importCvn(file: Buffer, name: string): Promise<MeritImportDto> {
    const { body } = await agent
      .post('/api/merits/import/cvn')
      .attach('file', file, name)
      .expect(200);
    return body as MeritImportDto;
  }

  it('propone los méritos del PDF de la FECYT sin guardar nada', async () => {
    const result = await importCvn(await makeCvnPdf(cvnFixture), 'CVN.pdf');
    expect(result.proposals.map((proposal) => proposal.type)).toEqual([
      'grant',
      'professional_activity',
      'academic_record',
      'other_degree',
      'master',
      'doctorate',
      'language',
      'project',
      'article',
      'article',
      'book',
      'book_chapter',
      'conference_talk',
      'poster',
      'research_stay',
    ]);
    expect(result.proposals.filter((proposal) => proposal.missing.length > 0)).toHaveLength(4);
    expect(result.proposals.every((proposal) => proposal.duplicateOf === null)).toBe(true);
    expect(result.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: expect.stringContaining('Docencia') }),
      ]),
    );
    expect((await agent.get('/api/merits').expect(200)).body).toEqual([]);
  });

  it('acepta también el XML suelto', async () => {
    const result = await importCvn(Buffer.from(cvnFixture, 'utf8'), 'cvn.xml');
    expect(result.proposals.length).toBeGreaterThan(0);
  });

  it('explica qué hacer si el PDF no lleva los datos del CVN', async () => {
    const { body } = await agent
      .post('/api/merits/import/cvn')
      .attach('file', await makePdf(2, 'CV escaneado'), 'cv.pdf')
      .expect(400);
    expect(body.message).toMatch(/no incluye los datos del CVN/);
    await agent.post('/api/merits/import/cvn').expect(400);
  });

  it('añade en bloque los aceptados y después los reconoce como repetidos', async () => {
    const { proposals } = await importCvn(await makeCvnPdf(cvnFixture), 'CVN.pdf');
    const ready = proposals.filter((proposal) => proposal.missing.length === 0);
    expect(ready.length).toBeGreaterThan(0);

    const { body } = await agent
      .post('/api/merits/bulk')
      .send({
        merits: ready.map(({ type, data }) => ({ type, data, notes: null, documentIds: [] })),
      })
      .expect(201);
    const created = body as MeritDto[];
    expect(created.map((merit) => merit.type)).toEqual(ready.map((proposal) => proposal.type));
    expect(created.map((merit) => merit.cvSection)).toEqual(
      ready.map((proposal) => proposal.cvSection),
    );

    const again = await importCvn(await makeCvnPdf(cvnFixture), 'CVN.pdf');
    const byKey = new Map(again.proposals.map((proposal) => [proposal.title, proposal]));
    for (const [index, proposal] of ready.entries()) {
      expect(byKey.get(proposal.title)?.duplicateOf).toBe(created[index]!.id);
    }
  });

  it('el alta en bloque es todo o nada', async () => {
    const before = ((await agent.get('/api/merits').expect(200)).body as MeritDto[]).length;
    const { body } = await agent
      .post('/api/merits/bulk')
      .send({
        merits: [
          { type: 'language', data: MERIT_EXAMPLES.language, notes: null, documentIds: [] },
          {
            type: 'article',
            data: { ...MERIT_EXAMPLES.article, title: '' },
            notes: null,
            documentIds: [],
          },
        ],
      })
      .expect(400);
    expect(body.issues).toEqual([{ path: 'merits.1.data.title', message: 'Obligatorio' }]);
    const after = ((await agent.get('/api/merits').expect(200)).body as MeritDto[]).length;
    expect(after).toBe(before);
    await agent.post('/api/merits/bulk').send({ merits: [] }).expect(400);
  });
});
