import {
  type DocumentDto,
  type DocumentKind,
  EMPTY_TAX_DATA,
  type PackageDto,
  type PositionDto,
  type ProcedureDtoOf,
  type ProfileInput,
  type UploadResult,
  type ValidationResult,
} from '@docunex/shared';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractPageTexts } from '../src/pdf/text.js';
import { createTestApp, loginAs, type TestApp, waitFor } from './support/app.js';
import { makePdf, makeSignedPdf, makeTextPdf } from './support/fixtures.js';

type ContractDto = ProcedureDtoOf<'contract_formalization'>;

const profile: ProfileInput = {
  lastNames: 'Fernández Gómez',
  firstName: 'Lucía',
  dni: '12345678Z',
  birthDate: '1995-03-14',
  address: 'C/ Ejemplo, 12',
  postalCode: '10003',
  city: 'Cáceres',
  province: 'Cáceres',
  email: 'lucia@example.com',
  phone: '600000000',
  degree: 'Grado en Ingeniería Informática',
  idDocumentId: null,
  degreeVerifications: [],
  nationality: 'Española',
  citizenship: 'spanish',
  idIssuePlace: 'Cáceres',
  idIssueDate: '2021-06-01',
  birthPlace: 'Plasencia',
  birthProvince: 'Cáceres',
  maritalStatus: 'married',
  degreeUniversity: 'Universidad de Extremadura',
  socialSecurityRegime: 'general',
  socialSecurityNumber: '28/12345678/40',
  iban: 'ES91 2100 0418 4502 0005 1332',
  bankName: 'Banco de Ejemplo',
  tax: { ...EMPTY_TAX_DATA, familySituation: 'other' },
  familyMembers: [
    {
      lastNames: 'Pérez Ruiz',
      firstName: 'Mario',
      relationship: 'spouse',
      birthDate: '1993-01-20',
      dependent: false,
      livesWithYou: true,
      disability: 'none',
      reducedMobility: false,
      adoptionDate: null,
      exclusiveCustody: false,
      cohabitingDescendants: null,
    },
  ],
};

/** Descarga un fichero binario con supertest. */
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

describe('Formalización del contrato (e2e)', () => {
  let app: TestApp;
  let agent: TestAgent;
  let position: PositionDto;
  let procedure: ContractDto;
  const documents: Record<string, DocumentDto> = {};
  const uploaded: Record<string, Buffer> = {};

  async function upload(label: string, kind: DocumentKind, data: Buffer): Promise<DocumentDto> {
    const { body } = await agent
      .post('/api/documents')
      .field('kind', kind)
      .attach('files', data, `${label}.pdf`)
      .expect(201);
    const [result] = body as UploadResult[];
    if (result?.status !== 'created') throw new Error(`No se subió ${label}`);
    documents[label] = await waitFor(async () => {
      const { body: document } = await agent.get(`/api/documents/${result.document.id}`);
      return (document as DocumentDto).status === 'ready' ? (document as DocumentDto) : undefined;
    });
    uploaded[label] = data;
    return documents[label];
  }

  beforeAll(async () => {
    app = await createTestApp();
    agent = await loginAs(app, 'lucia@example.com');
    await upload('DNI', 'identity', await makePdf(1, 'DNI'));
    await upload('Informe medico', 'medical', await makePdf(1, 'Informe medico'));
    await upload('Afiliacion', 'social_security', await makePdf(1, 'Afiliacion'));
    await upload('Vida laboral', 'work_history', await makeSignedPdf(2, 'Vida laboral'));
    await upload('Libro de familia', 'family_book', await makePdf(2, 'Libro de familia'));
    const { body } = await agent
      .post('/api/positions')
      .send({
        code: 'IN654321',
        resolutionDate: '2026-07-01',
        title: 'Investigador/a',
        area: 'Ingeniería Telemática',
        department: 'Ingeniería de Sistemas Informáticos y Telemáticos',
        center: 'Escuela Politécnica (Cáceres)',
        deadline: null,
        notes: null,
      })
      .expect(201);
    position = body as PositionDto;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  it('reconoce los documentos electrónicos originales', () => {
    expect(documents['Vida laboral']!.authenticity).toBe('signature');
    expect(documents.DNI!.authenticity).toBe('none');
  });

  it('se crea con los datos propuestos y sin documentos', async () => {
    await agent
      .put('/api/profile')
      .send({ ...profile, idDocumentId: documents.DNI!.id })
      .expect(200);
    const { body } = await agent
      .post('/api/procedures')
      .send({ kind: 'contract_formalization', positionId: position.id })
      .expect(201);
    procedure = body as ContractDto;
    expect(procedure).toMatchObject({
      kind: 'contract_formalization',
      status: 'draft',
      deadline: null,
      data: { contractType: 'pci', place: 'Cáceres', degreeProof: 'uex_authorization' },
      // Los huecos empiezan vacíos: la web propone los documentos, no se ponen solos.
      documents: {},
    });
    expect(procedure.expone).toContain('plaza IN654321');
    for (const [slot, label] of [
      ['identity', 'DNI'],
      ['medical', 'Informe medico'],
      ['social_security', 'Afiliacion'],
      ['work_history', 'Vida laboral'],
      ['family_book', 'Libro de familia'],
    ] as const) {
      await agent
        .put(`/api/procedures/${procedure.id}/documents/${slot}`)
        .send({ documentIds: [documents[label]!.id] })
        .expect(200);
    }
    // Solo una formalización por plaza.
    await agent
      .post('/api/procedures')
      .send({ kind: 'contract_formalization', positionId: position.id })
      .expect(409);
  });

  it('calcula el plazo en días hábiles desde la publicación del acta', async () => {
    const { body } = await agent
      .patch(`/api/procedures/${procedure.id}`)
      .send({ data: { minutesDate: '2026-10-21' } })
      .expect(200);
    // Solo se envía lo que cambia: el resto de los datos se conserva.
    expect((body as ContractDto).data).toMatchObject({
      place: 'Cáceres',
      minutesDate: '2026-10-21',
    });
    expect((body as ContractDto).deadline).toBe('2026-11-04');
    const invalid = await agent
      .patch(`/api/procedures/${procedure.id}`)
      .send({ data: { contractType: 'otro' } })
      .expect(400);
    expect(invalid.body.issues[0].path).toBe('data.contractType');
    // Los méritos son solo de las solicitudes PCI.
    await agent.put(`/api/procedures/${procedure.id}/merits`).send({ meritIds: [] }).expect(400);
    procedure = body as ContractDto;
  });

  it('valida el perfil y los documentos obligatorios', async () => {
    await agent
      .put(`/api/procedures/${procedure.id}/documents/social_security`)
      .send({ documentIds: [] })
      .expect(200);
    const { body } = await agent.get(`/api/procedures/${procedure.id}/validation`).expect(200);
    const result = body as ValidationResult;
    expect(result.errors.map((issue) => issue.code)).toEqual(['SLOT_EMPTY']);
    expect(result.files?.map((file) => file.role)).toEqual(['signed', 'unsigned', 'original']);
    await agent
      .put(`/api/procedures/${procedure.id}/documents/social_security`)
      .send({ documentIds: [documents.Afiliacion!.id] })
      .expect(200);
  });

  it('genera la solicitud firmable, la declaración sin firmar y el original intacto', async () => {
    const { body: queued } = await agent
      .post(`/api/procedures/${procedure.id}/packages`)
      .expect(202);
    const pkg = await waitFor(
      async () => {
        const { body } = await agent.get(`/api/packages/${queued.id}`).expect(200);
        return ['done', 'failed'].includes(body.status) ? (body as PackageDto) : undefined;
      },
      { timeoutMs: 60_000 },
    );
    expect(pkg.errors).toEqual([]);
    expect(pkg.files.map((file) => file.role)).toEqual(['signed', 'unsigned', 'original']);
    expect(pkg.files[2]!.filename).toBe('03 Vida laboral.pdf');
    expect(pkg.documents).toEqual([]);

    const { body: signed } = await binary(agent, `/api/packages/${pkg.id}/files/0`).expect(200);
    const pages = extractPageTexts(signed as Buffer);
    expect(pages[0]).toContain('IN654321');
    expect(pages[0]).toContain('Lucía Fernández Gómez');
    const text = pages.join(' ');
    for (const part of ['DNI - pagina 1', 'Informe medico - pagina 1', 'Libro de familia']) {
      expect(text).toContain(part);
    }
    expect(pkg.layout.map((part) => part.title)).toEqual([
      'Solicitud de formalización del contrato',
      'DNI o documento de identidad: DNI',
      'Informe médico de aptitud: Informe medico',
      'Afiliación a la Seguridad Social o mutualidad: Afiliacion',
      'Libro de familia: Libro de familia',
      'Autorización para consultar los títulos de la UEx',
      'Datos administrativos y económicos (impreso nº 11)',
      'Modelo 145 (retenciones del IRPF)',
    ]);

    const { body: declaration } = await binary(agent, `/api/packages/${pkg.id}/files/1`).expect(
      200,
    );
    expect(extractPageTexts(declaration as Buffer).join(' ')).toContain('Lucía Fernández Gómez');

    const { body: original } = await binary(agent, `/api/packages/${pkg.id}/files/2`).expect(200);
    expect(Buffer.compare(original as Buffer, uploaded['Vida laboral']!)).toBe(0);

    const { body: zip, headers } = await binary(agent, `/api/packages/${pkg.id}/zip`).expect(200);
    expect(headers['content-type']).toBe('application/zip');
    expect((zip as Buffer).subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');

    const other = await loginAs(app, 'otro@example.com');
    await other.get(`/api/packages/${pkg.id}/zip`).expect(404);
  }, 90_000);

  it('avisa de que lo generado está desfasado cuando cambian los datos', async () => {
    const outdated = async () =>
      (
        (await agent.get(`/api/procedures/${procedure.id}/validation`).expect(200))
          .body as ValidationResult
      ).outdated;
    expect(await outdated()).toBe(false);
    await agent
      .put(`/api/procedures/${procedure.id}/documents/family_book`)
      .send({ documentIds: [] })
      .expect(200);
    expect(await outdated()).toBe(true);
    await agent
      .put(`/api/procedures/${procedure.id}/documents/family_book`)
      .send({ documentIds: [documents['Libro de familia']!.id] })
      .expect(200);
    expect(await outdated()).toBe(false);
  });

  it('avisa si el DNI aportado está caducado, sin dejar desfasado lo generado', async () => {
    const validation = async () =>
      (await agent.get(`/api/procedures/${procedure.id}/validation`).expect(200))
        .body as ValidationResult;
    const dni = documents.DNI!.id;
    await agent.patch(`/api/documents/${dni}`).send({ expiresAt: '2026-01-15' }).expect(200);
    const result = await validation();
    expect(result.warnings).toContainEqual({
      code: 'DOCUMENT_EXPIRED',
      message:
        'Tu DNI caducó el 15/01/2026. Aporta el DNI renovado o el resguardo de la renovación.',
      documentId: dni,
      slot: 'identity',
    });
    // La caducidad solo cuenta para las reglas: lo generado sigue valiendo.
    expect(result.outdated).toBe(false);
    await agent.patch(`/api/documents/${dni}`).send({ expiresAt: null }).expect(200);
    expect((await validation()).warnings.map((issue) => issue.code)).not.toContain(
      'DOCUMENT_EXPIRED',
    );
  });

  it('la caducidad leída sigue avisando hasta que el usuario decide la caducidad', async () => {
    const expiredWarnings = async () =>
      (
        (await agent.get(`/api/procedures/${procedure.id}/validation`).expect(200))
          .body as ValidationResult
      ).warnings.filter((issue) => issue.code === 'DOCUMENT_EXPIRED');
    const dni = await upload(
      'DNI caducado',
      'identity',
      await makeTextPdf(
        'ESPAÑA DOCUMENTO NACIONAL DE IDENTIDAD APELLIDOS FERNÁNDEZ GÓMEZ NOMBRE LUCÍA SEXO F NACIONALIDAD ESP FECHA DE NACIMIENTO 14 03 1995 VALIDEZ 12 05 2025 DNI 12345678Z',
      ),
    );
    expect(dni).toMatchObject({ expiresAt: null, detected: { expiresAt: '2025-05-12' } });
    await agent
      .put(`/api/procedures/${procedure.id}/documents/identity`)
      .send({ documentIds: [dni.id] })
      .expect(200);
    const read = (name: string) => [
      {
        code: 'DOCUMENT_EXPIRED',
        message: `Según lo que hemos leído en "${name}", tu DNI caducó el 12/05/2025. Aporta el DNI renovado o el resguardo de la renovación.`,
        documentId: dni.id,
        slot: 'identity',
      },
    ];
    expect(await expiredWarnings()).toEqual(read('DNI caducado'));

    // Descartar la propuesta o renombrarlo no decide la caducidad: el aviso sigue.
    const { body: dismissed } = await agent
      .post(`/api/documents/${dni.id}/suggestion/dismiss`)
      .expect(200);
    expect(dismissed).toMatchObject({ suggestion: null, detected: { expiresAt: '2025-05-12' } });
    expect(await expiredWarnings()).toEqual(read('DNI caducado'));
    const { body: renamed } = await agent
      .patch(`/api/documents/${dni.id}`)
      .send({ name: 'DNI de Lucía', kind: 'identity', issuedAt: '2015-05-12' })
      .expect(200);
    expect(renamed).toMatchObject({ detected: { expiresAt: '2025-05-12' } });
    expect(await expiredWarnings()).toEqual(read('DNI de Lucía'));

    // Poner otra fecha la sustituye; dejarla vacía a propósito, también.
    const { body: renewed } = await agent
      .patch(`/api/documents/${dni.id}`)
      .send({ expiresAt: '2035-05-12' })
      .expect(200);
    expect(renewed).toMatchObject({ expiresAt: '2035-05-12', detected: { expiresAt: null } });
    expect(await expiredWarnings()).toEqual([]);
    const { body: permanent } = await agent
      .patch(`/api/documents/${dni.id}`)
      .send({ expiresAt: null })
      .expect(200);
    expect(permanent).toMatchObject({ expiresAt: null, detected: { expiresAt: null } });
    expect(await expiredWarnings()).toEqual([]);
    // Y sigue decidida aunque después se edite otra cosa.
    await agent.patch(`/api/documents/${dni.id}`).send({ name: 'DNI' }).expect(200);
    expect(await expiredWarnings()).toEqual([]);

    await agent
      .put(`/api/procedures/${procedure.id}/documents/identity`)
      .send({ documentIds: [documents.DNI!.id] })
      .expect(200);
  });

  it('la plaza muestra sus trámites', async () => {
    const { body } = await agent.get(`/api/positions/${position.id}`).expect(200);
    expect((body as PositionDto).procedures).toEqual([
      {
        id: procedure.id,
        kind: 'contract_formalization',
        status: 'generated',
        deadline: '2026-11-04',
      },
    ]);
  });
});
