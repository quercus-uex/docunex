import { describe, expect, it } from 'vitest';
import { MERIT_EXAMPLES } from './merits/examples.js';
import {
  effectiveExpiry,
  validatePciApplication,
  type ValidationDocument,
  type PciValidationInput,
  type ValidationMerit,
} from './validation.js';

function doc(id: string, overrides: Partial<ValidationDocument> = {}): ValidationDocument {
  return {
    id,
    name: `Documento ${id}`,
    kind: 'certificate',
    status: 'ready',
    pdfSize: 100_000,
    originalIsPdf: true,
    originalSize: 100_000,
    authenticity: null,
    issuedAt: null,
    expiresAt: null,
    detected: { socialSecurityNumber: null, idNumber: null, expiresAt: null },
    ...overrides,
  };
}

const transcript = doc('certificacion', { kind: 'transcript' });

function merit(overrides: Partial<ValidationMerit> = {}): ValidationMerit {
  return {
    id: 'm1',
    type: 'academic_record',
    data: MERIT_EXAMPLES.academic_record,
    cvSection: '2.a',
    summary: 'Grado (media 8,12)',
    documents: [transcript],
    ...overrides,
  };
}

function input(overrides: Partial<PciValidationInput> = {}): PciValidationInput {
  return {
    profile: {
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
      degree: 'Grado',
      idDocumentId: 'dni',
      degreeVerifications: [],
    },
    idDocument: doc('dni', { kind: 'identity' }),
    position: { code: 'IN123456', resolutionDate: '2026-09-15' },
    date: '2026-09-28',
    requirementDocuments: [doc('titulo', { kind: 'degree' }), transcript],
    merits: [merit()],
    ...overrides,
  };
}

const codes = (issues: { code: string }[]) => issues.map((issue) => issue.code);

describe('validatePciApplication', () => {
  it('una solicitud completa no tiene errores ni avisos', () => {
    const result = validatePciApplication(input());
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    // DNI, título y certificación (compartida con el mérito) cuentan una vez.
    expect(result.sizeEstimate).toBe(300_000 + 3 * 100_000);
  });

  it('exige el perfil completo, la fecha de resolución y la de la solicitud', () => {
    const base = input();
    const result = validatePciApplication({
      ...base,
      profile: { ...base.profile, phone: null, idDocumentId: null },
      idDocument: null,
      position: { code: 'IN12', resolutionDate: null },
      date: null,
    });
    expect(codes(result.errors)).toEqual([
      'PROFILE_INCOMPLETE',
      'POSITION_CODE',
      'POSITION_RESOLUTION_DATE',
      'APPLICATION_DATE',
    ]);
    expect(result.errors[0]!.message).toBe('Completa el perfil: falta Teléfono, Copia del DNI.');
  });

  it('exige méritos válidos, con justificantes y documentos procesados', () => {
    const result = validatePciApplication(
      input({
        requirementDocuments: [doc('titulo', { kind: 'degree', status: 'processing' })],
        merits: [
          merit({ data: { degree: '' } }),
          merit({
            id: 'm2',
            type: 'language',
            data: MERIT_EXAMPLES.language,
            cvSection: '2.f',
            documents: [],
          }),
          merit({
            id: 'm3',
            type: 'language',
            data: MERIT_EXAMPLES.language,
            cvSection: '2.f',
            documents: [doc('roto', { status: 'error' })],
          }),
        ],
      }),
    );
    expect(result.errors.map((issue) => [issue.code, issue.meritId ?? issue.documentId])).toEqual([
      ['DOCUMENT_NOT_READY', 'titulo'],
      ['DOCUMENT_NOT_READY', 'roto'],
      ['MERIT_INVALID', 'm1'],
      ['MERIT_WITHOUT_DOCUMENTS', 'm2'],
    ]);
  });

  it('avisa de bloque 5 vacío, titulación sin acreditar, 2.a sin certificación y apartados de una entrada', () => {
    const result = validatePciApplication(
      input({
        requirementDocuments: [],
        merits: [
          merit({ documents: [doc('papeleta')] }),
          merit({ id: 'm2', documents: [transcript] }),
        ],
      }),
    );
    expect(codes(result.warnings)).toEqual([
      'ACADEMIC_RECORD_WITHOUT_TRANSCRIPT',
      'SECTION_SINGLE_ENTRY',
      'NO_REQUIREMENT_DOCUMENTS',
      'NO_DEGREE_PROOF',
    ]);
  });

  it('la homologación acredita la titulación', () => {
    const result = validatePciApplication(
      input({ requirementDocuments: [doc('homologacion', { kind: 'degree_recognition' })] }),
    );
    expect(codes(result.warnings)).not.toContain('NO_DEGREE_PROOF');
  });

  it('avisa si la copia del DNI es de otro DNI', () => {
    const detected = (idNumber: string) => ({
      socialSecurityNumber: null,
      idNumber,
      expiresAt: null,
    });
    const result = validatePciApplication(
      input({ idDocument: doc('dni', { kind: 'identity', detected: detected('87654321X') }) }),
    );
    expect(codes(result.warnings)).toEqual(['ID_MISMATCH']);
    expect(result.warnings[0]!.documentId).toBe('dni');
    expect(
      validatePciApplication(
        input({ idDocument: doc('dni', { kind: 'identity', detected: detected('12345678Z') }) }),
      ).warnings,
    ).toEqual([]);
  });

  it('avisa si la copia del DNI está caducada o caduca pronto', () => {
    const dni = (overrides: Partial<ValidationDocument>) =>
      input({ idDocument: doc('dni', { kind: 'identity', ...overrides }), today: '2026-10-24' });
    const expired = validatePciApplication(dni({ expiresAt: '2026-05-12' }));
    expect(expired.warnings).toEqual([
      {
        code: 'DOCUMENT_EXPIRED',
        message:
          'Tu DNI caducó el 12/05/2026. Aporta el DNI renovado o el resguardo de la renovación.',
        documentId: 'dni',
      },
    ]);
    const soon = validatePciApplication(dni({ expiresAt: '2026-11-10' }));
    expect(codes(soon.warnings)).toEqual(['DOCUMENT_EXPIRES_SOON']);
    expect(soon.warnings[0]!.message).toBe(
      'Tu DNI caduca pronto, el 10/11/2026. Si lo renuevas antes de presentar el trámite, aporta el nuevo.',
    );
    expect(validatePciApplication(dni({ expiresAt: '2031-05-12' })).warnings).toEqual([]);
  });

  it('con la caducidad leída y sin confirmar, el aviso lo dice', () => {
    const result = validatePciApplication(
      input({
        idDocument: doc('dni', {
          kind: 'passport',
          detected: { socialSecurityNumber: null, idNumber: null, expiresAt: '2026-01-31' },
        }),
        today: '2026-10-24',
      }),
    );
    expect(result.warnings[0]!.message).toBe(
      'Según lo que hemos leído en "Documento dni", tu pasaporte caducó el 31/01/2026. Aporta el pasaporte renovado o el resguardo de la renovación.',
    );
    // La caducidad leída solo cuenta en los documentos de identidad y de residencia.
    expect(
      validatePciApplication(
        input({
          requirementDocuments: [
            doc('titulo', {
              kind: 'degree',
              detected: { socialSecurityNumber: null, idNumber: null, expiresAt: '2026-01-31' },
            }),
            transcript,
          ],
          today: '2026-10-24',
        }),
      ).warnings,
    ).toEqual([]);
  });

  it('effectiveExpiry: la confirmada manda; si no hay, la leída en los documentos que caducan', () => {
    const read = { socialSecurityNumber: null, idNumber: null, expiresAt: '2026-01-31' };
    expect(effectiveExpiry(doc('dni', { kind: 'identity', detected: read }))).toEqual({
      expiresAt: '2026-01-31',
      confirmed: false,
    });
    expect(
      effectiveExpiry(doc('dni', { kind: 'identity', expiresAt: '2031-05-12', detected: read })),
    ).toEqual({ expiresAt: '2031-05-12', confirmed: true });
    expect(effectiveExpiry(doc('titulo', { kind: 'degree', detected: read }))).toEqual({
      expiresAt: null,
      confirmed: false,
    });
    expect(effectiveExpiry(doc('dni', { kind: 'identity' }))).toEqual({
      expiresAt: null,
      confirmed: false,
    });
  });

  it('los QR del perfil acreditan la titulación', () => {
    const base = input({ requirementDocuments: [transcript] });
    const result = validatePciApplication({
      ...base,
      profile: { ...base.profile, degreeVerifications: [{ degreeName: 'Grado', code: 'X' }] },
    });
    expect(codes(result.warnings)).toEqual([]);
  });

  it('avisa si el tamaño estimado supera los 10 MB', () => {
    const result = validatePciApplication(
      input({ requirementDocuments: [doc('escaneo', { kind: 'degree', pdfSize: 11_000_000 })] }),
    );
    expect(codes(result.warnings)).toEqual(['SIZE_ESTIMATE_OVER_LIMIT']);
    expect(result.warnings[0]!.message).toContain('11,5 MB');
    // Presupuesto: los documentos más pesados primero.
    expect(result.largestDocuments.map((document) => [document.id, document.size])).toEqual([
      ['escaneo', 11_000_000],
      ['dni', 100_000],
      ['certificacion', 100_000],
    ]);
  });
});
