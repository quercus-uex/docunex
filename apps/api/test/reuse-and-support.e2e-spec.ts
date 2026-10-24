import {
  type DocumentDto,
  FEEDBACK_MAX_PER_HOUR,
  MERIT_EXAMPLES,
  type MeritDto,
  type PositionDto,
  type ProcedureDto,
  type UploadResult,
} from '@docunex/shared';
import type TestAgent from 'supertest/lib/agent.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { today } from '../src/generation/snapshot.js';
import { createTestApp, loginAs, type TestApp, waitFor } from './support/app.js';
import { makePdf } from './support/fixtures.js';

describe('Reutilizar solicitudes, preferencias y "¿Algo no funciona?" (e2e)', () => {
  let app: TestApp;
  let agent: TestAgent;
  let other: TestAgent;

  async function upload(label: string, kind: string): Promise<DocumentDto> {
    const { body } = await agent
      .post('/api/documents')
      .field('kind', kind)
      .attach('files', await makePdf(1, label), `${label}.pdf`)
      .expect(201);
    const [result] = body as UploadResult[];
    if (result?.status !== 'created') throw new Error(`No se subió ${label}`);
    return waitFor(async () => {
      const { body: document } = await agent.get(`/api/documents/${result.document.id}`);
      return (document as DocumentDto).status === 'ready' ? (document as DocumentDto) : undefined;
    });
  }

  async function createPosition(
    client: TestAgent,
    code: string,
    deadline: string | null,
  ): Promise<PositionDto> {
    const { body } = await client
      .post('/api/positions')
      .send({
        code,
        resolutionDate: '2026-09-15',
        title: `Plaza ${code}`,
        area: null,
        deadline,
        notes: null,
      })
      .expect(201);
    return body as PositionDto;
  }

  beforeAll(async () => {
    app = await createTestApp();
    agent = await loginAs(app, 'ana@example.com');
    other = await loginAs(app, 'otra@example.com');
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('usar una solicitud PCI para otra convocatoria', () => {
    let source: ProcedureDto;
    let first: PositionDto;
    let second: PositionDto;
    let merits: MeritDto[];
    let requirements: string[];

    beforeAll(async () => {
      const degree = await upload('Titulo', 'degree');
      const transcript = await upload('Certificacion', 'transcript');
      const article = await upload('Articulo', 'publication');
      requirements = [transcript.id, degree.id];
      merits = [];
      for (const type of ['article', 'project'] as const) {
        const { body } = await agent
          .post('/api/merits')
          .send({ type, data: MERIT_EXAMPLES[type], notes: null, documentIds: [article.id] })
          .expect(201);
        merits.push(body as MeritDto);
      }
      first = await createPosition(agent, 'IN100001', '2026-11-02');
      second = await createPosition(agent, 'IN100002', '2026-12-15');
      const { body } = await agent
        .post('/api/procedures')
        .send({ kind: 'pci_application', positionId: first.id })
        .expect(201);
      source = body as ProcedureDto;
      await agent
        .put(`/api/procedures/${source.id}/documents/requirements`)
        .send({ documentIds: requirements })
        .expect(200);
      // Solo el segundo mérito, para comprobar que se copia la selección y no todos.
      await agent
        .put(`/api/procedures/${source.id}/merits`)
        .send({ meritIds: [merits[1]!.id] })
        .expect(200);
      const { body: updated } = await agent
        .patch(`/api/procedures/${source.id}`)
        .send({ date: '2026-10-01', expone: 'Texto personalizado de la plaza IN100001' })
        .expect(200);
      source = updated as ProcedureDto;
    });

    it('crea un borrador para la plaza nueva con los mismos méritos y requisitos', async () => {
      // Una solicitud ya registrada también se puede reutilizar.
      await app
        .get(DataSource)
        .query(`UPDATE procedures SET status = 'registered' WHERE id = $1`, [source.id]);
      const { body } = await agent
        .post(`/api/procedures/${source.id}/duplicate`)
        .send({ positionId: second.id })
        .expect(201);
      const copy = body as ProcedureDto;
      expect(copy.id).not.toBe(source.id);
      expect(copy).toMatchObject({
        kind: 'pci_application',
        status: 'draft',
        position: { id: second.id, code: 'IN100002' },
        // Lo propio de la convocatoria no se copia: fecha de hoy, plazo de la plaza nueva y textos
        // propuestos para ella.
        date: today(),
        deadline: '2026-12-15',
        meritIds: [merits[1]!.id],
        documents: { requirements },
        latestPackage: null,
        registryEntries: [],
        data: {},
      });
      expect(copy.expone).toContain('IN100002');
      expect(copy.expone).not.toContain('IN100001');
      expect(copy.solicita).toContain('IN100002');

      // El original no cambia.
      const { body: original } = await agent.get(`/api/procedures/${source.id}`).expect(200);
      expect(original).toMatchObject({
        status: 'registered',
        date: '2026-10-01',
        position: { id: first.id },
        meritIds: [merits[1]!.id],
        documents: { requirements },
      });

      // La copia es independiente: cambiar su selección no toca la del original.
      await agent
        .put(`/api/procedures/${copy.id}/merits`)
        .send({ meritIds: merits.map((merit) => merit.id) })
        .expect(200);
      const { body: after } = await agent.get(`/api/procedures/${source.id}`).expect(200);
      expect((after as ProcedureDto).meritIds).toEqual([merits[1]!.id]);
    });

    it('pide una plaza propia y solo admite solicitudes PCI', async () => {
      await agent.post(`/api/procedures/${source.id}/duplicate`).send({}).expect(400);
      const foreign = await createPosition(other, 'IN100003', null);
      await agent
        .post(`/api/procedures/${source.id}/duplicate`)
        .send({ positionId: foreign.id })
        .expect(404);
      // Otro usuario no puede copiar un trámite ajeno.
      await other
        .post(`/api/procedures/${source.id}/duplicate`)
        .send({ positionId: foreign.id })
        .expect(404);

      const { body: contract } = await agent
        .post('/api/procedures')
        .send({ kind: 'contract_formalization', positionId: first.id })
        .expect(201);
      const { body } = await agent
        .post(`/api/procedures/${(contract as ProcedureDto).id}/duplicate`)
        .send({ positionId: second.id })
        .expect(400);
      expect(body.message).toMatch(/solicitudes de plaza PCI/);
    });
  });

  describe('preferencias', () => {
    it('recuerda que se cerró la bienvenida, por usuario', async () => {
      await agent.get('/api/preferences').expect(200, { welcomeDismissed: false });
      await agent
        .patch('/api/preferences')
        .send({ welcomeDismissed: true })
        .expect(200, { welcomeDismissed: true });
      await agent.get('/api/preferences').expect(200, { welcomeDismissed: true });
      await other.get('/api/preferences').expect(200, { welcomeDismissed: false });
      await agent.patch('/api/preferences').send({ welcomeDismissed: 'sí' }).expect(400);
      await agent
        .patch('/api/preferences')
        .send({ welcomeDismissed: false })
        .expect(200, { welcomeDismissed: false });
    });
  });

  describe('¿Algo no funciona?', () => {
    it('guarda el mensaje con la página, la versión y el navegador', async () => {
      await agent
        .post('/api/feedback')
        .set('User-Agent', 'Navegador de prueba/1.0')
        .send({
          message: '  No se descarga el ZIP  ',
          route: '/tramites/123',
          appVersion: '1.2.3',
          contactOk: true,
        })
        .expect(204);
      const rows = (await app
        .get(DataSource)
        .query(
          'SELECT message, route, user_agent, app_version, contact_ok FROM feedback',
        )) as unknown[];
      expect(rows).toEqual([
        {
          message: 'No se descarga el ZIP',
          route: '/tramites/123',
          user_agent: 'Navegador de prueba/1.0',
          app_version: '1.2.3',
          contact_ok: true,
        },
      ]);
    });

    it('valida el mensaje y limita los envíos por hora', async () => {
      await agent.post('/api/feedback').send({ message: '   ' }).expect(400);
      await agent
        .post('/api/feedback')
        .send({ message: 'x'.repeat(4001) })
        .expect(400);
      // Ya hay uno de la prueba anterior.
      for (let index = 1; index < FEEDBACK_MAX_PER_HOUR; index++) {
        await agent
          .post('/api/feedback')
          .send({ message: `Mensaje ${index}` })
          .expect(204);
      }
      const { body } = await agent.post('/api/feedback').send({ message: 'Uno más' }).expect(429);
      expect(body.message).toMatch(/Espera un rato/);
      // El límite es por usuario.
      await other.post('/api/feedback').send({ message: 'Hola' }).expect(204);
    });

    it('exige sesión', async () => {
      const { default: request } = await import('supertest');
      await request(app.getHttpServer()).post('/api/feedback').send({ message: 'x' }).expect(401);
    });

    it('se borra con el usuario', async () => {
      const dataSource = app.get(DataSource);
      await dataSource.query(`DELETE FROM users WHERE email = 'otra@example.com'`);
      const [{ count }] = (await dataSource.query(
        'SELECT count(*)::int AS count FROM feedback',
      )) as [{ count: number }];
      expect(count).toBe(FEEDBACK_MAX_PER_HOUR);
    });
  });
});
