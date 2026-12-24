import { describe, expect, it } from 'vitest';
import { EMPTY_TAX_DATA, type FamilyMemberData } from '../profile.js';
import type { ValidationDocument } from '../validation.js';
import {
  type ContractContext,
  contractRequirements,
  DEFAULT_CONTRACT_DATA,
  formalizationChecklist,
  planContractFiles,
} from './contract.js';
import {
  type ContractValidationInput,
  validateContractFormalization,
} from './contract-validation.js';

function context(overrides: Partial<ContractContext> = {}): ContractContext {
  return {
    data: DEFAULT_CONTRACT_DATA,
    citizenship: 'spanish',
    hasSpouseOrChildren: false,
    ...overrides,
  };
}

const slotsOf = (ctx: ContractContext) =>
  contractRequirements(ctx).map((requirement) =>
    requirement.type === 'form'
      ? `form:${requirement.form}`
      : `${requirement.slot}${requirement.required ? '' : '?'}`,
  );

describe('contractRequirements', () => {
  it('PCI con título de la UEx, español y sin familia', () => {
    expect(slotsOf(context())).toEqual([
      'form:formalization_request',
      'identity',
      'medical',
      'social_security',
      'family_book?',
      'form:degree_authorization',
      'form:incompatibility_declaration',
      'work_history?',
      'form:administrative_data',
      'form:irpf_145',
      'other?',
    ]);
  });

  it('predoctoral extranjero con título extranjero, familia y otra actividad', () => {
    const slots = slotsOf(
      context({
        citizenship: 'other',
        hasSpouseOrChildren: true,
        data: {
          ...DEFAULT_CONTRACT_DATA,
          contractType: 'predoctoral',
          degreeProof: 'document',
          foreignDegree: true,
          previousPublicEmployment: true,
          otherActivity: {
            activity: 'Docencia',
            destination: null,
            authorizedBy: null,
            authorizationDate: null,
          },
        },
      }),
    );
    expect(slots).toEqual([
      'form:formalization_request',
      'identity',
      'nie',
      'visa',
      'medical',
      'social_security',
      'family_book',
      'degree',
      'degree_recognition',
      'form:incompatibility_declaration',
      'doctoral_enrollment',
      'work_history',
      'service_record',
      'form:administrative_data',
      'form:irpf_145',
      'teaching_hours?',
      'compatibility_request?',
      'other?',
    ]);
  });
});

const doc = (id: string, originalIsPdf = true) => ({ id, name: `Documento ${id}`, originalIsPdf });

describe('formalizationChecklist', () => {
  it('marca lo que se adjunta y relaciona el resto en "Otros documentos"', () => {
    const result = formalizationChecklist(
      context({ data: { ...DEFAULT_CONTRACT_DATA, medicalStatus: 'appointment' } }),
      {
        identity: [doc('dni')],
        medical: [doc('cita')],
        social_security: [doc('nss')],
        other: [doc('extra')],
      },
    );
    expect(result.checked).toEqual([
      'identity',
      'social_security',
      'degree',
      'declaration',
      'administrative_data',
      'irpf',
    ]);
    expect(result.otherDocuments).toEqual([
      expect.stringContaining('Justificante de la cita previa'),
      'Documento extra',
    ]);
  });
});

describe('planContractFiles', () => {
  it('separa la declaración sin firmar y los originales electrónicos', () => {
    const { files, merged } = planContractFiles(
      context({ data: { ...DEFAULT_CONTRACT_DATA, degreeProof: 'document' } }),
      {
        identity: [doc('dni', false)],
        medical: [doc('medico')],
        social_security: [doc('nss')],
        degree: [doc('titulo')],
        work_history: [doc('vida', false)],
      },
    );
    expect(files.map((file) => [file.role, file.parts.length])).toEqual([
      ['signed', 7],
      ['unsigned', 1],
      ['original', 1],
    ]);
    expect(files[0]!.parts[0]).toEqual({ type: 'form', form: 'formalization_request' });
    expect(files[2]!.title).toBe('Documento titulo');
    // Una vida laboral escaneada no es un original: va con las copias.
    expect(merged.map((document) => document.id)).toEqual(['vida']);
  });

  it('no pasa de 5 ficheros: los originales que no caben se unen al primero', () => {
    const { files, merged } = planContractFiles(
      context({
        data: {
          ...DEFAULT_CONTRACT_DATA,
          contractType: 'predoctoral',
          degreeProof: 'document',
          foreignDegree: true,
          previousPublicEmployment: true,
        },
      }),
      {
        degree: [doc('titulo')],
        degree_recognition: [doc('homologacion')],
        work_history: [doc('vida')],
        service_record: [doc('servicios')],
      },
    );
    expect(files).toHaveLength(5);
    expect(merged.map((document) => document.id)).toEqual(['servicios']);
  });
});

function vdoc(id: string, overrides: Partial<ValidationDocument> = {}): ValidationDocument {
  return {
    id,
    name: `Documento ${id}`,
    kind: 'other',
    status: 'ready',
    pdfSize: 200_000,
    originalIsPdf: true,
    originalSize: 200_000,
    authenticity: null,
    issuedAt: null,
    expiresAt: null,
    detected: { socialSecurityNumber: null, idNumber: null, expiresAt: null },
    ...overrides,
  };
}

const child: FamilyMemberData = {
  lastNames: 'Fernández Pérez',
  firstName: 'Marta',
  relationship: 'child',
  birthDate: '2020-05-01',
  dependent: true,
  livesWithYou: true,
  disability: 'none',
  reducedMobility: false,
  adoptionDate: null,
  exclusiveCustody: false,
  cohabitingDescendants: null,
};

function input(overrides: Partial<ContractValidationInput> = {}): ContractValidationInput {
  return {
    profile: {
      lastNames: 'Fernández Gómez',
      firstName: 'Lucía',
      dni: '12345678Z',
      birthDate: '1995-03-14',
      birthPlace: 'Cáceres',
      birthProvince: 'Cáceres',
      nationality: 'Española',
      citizenship: 'spanish',
      passport: null,
      idIssuePlace: 'Cáceres',
      idIssueDate: '2020-01-10',
      maritalStatus: 'single',
      address: 'C/ Ejemplo, 12',
      postalCode: '10003',
      city: 'Cáceres',
      province: 'Cáceres',
      email: 'lucia@example.com',
      phone: '600000000',
      landline: null,
      degree: 'Grado en Ingeniería Informática',
      degreeUniversity: 'Universidad de Extremadura',
      socialSecurityRegime: 'general',
      socialSecurityNumber: '281234567840',
      iban: 'ES9121000418450200051332',
      bankName: 'Banco de Ejemplo',
      tax: { ...EMPTY_TAX_DATA, familySituation: 'other' },
      familyMembers: [],
    },
    position: { code: 'IN123456', area: 'Ingeniería', department: 'Informática', center: 'EPCC' },
    date: '2026-10-22',
    deadline: '2026-11-04',
    data: { ...DEFAULT_CONTRACT_DATA, place: 'Cáceres' },
    documents: {
      identity: [vdoc('dni')],
      medical: [vdoc('medico')],
      social_security: [vdoc('nss')],
    },
    today: '2026-10-22',
    ...overrides,
  };
}

const codes = (issues: { code: string }[]) => issues.map((issue) => issue.code);

describe('validateContractFormalization', () => {
  it('un trámite completo no tiene errores ni avisos y prevé dos ficheros', () => {
    const result = validateContractFormalization(input());
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.files?.map((file) => file.role)).toEqual(['signed', 'unsigned']);
  });

  it('exige el perfil, los documentos obligatorios y los datos de la plaza', () => {
    const base = input();
    const result = validateContractFormalization({
      ...base,
      profile: { ...base.profile, iban: null, familyMembers: [child] },
      data: { ...base.data, place: null, category: null },
      documents: { identity: [vdoc('dni', { status: 'processing' })] },
      position: { ...base.position, center: null },
    });
    expect(codes(result.errors)).toEqual([
      'PROFILE_INCOMPLETE',
      'CONTRACT_CATEGORY',
      'CONTRACT_PLACE',
      'DOCUMENT_NOT_READY',
      'SLOT_EMPTY',
      'SLOT_EMPTY',
      'SLOT_EMPTY',
    ]);
    expect(result.errors[0]!.message).toContain('IBAN');
    expect(result.errors.at(-1)!.message).toContain('Libro de familia');
    expect(codes(result.warnings)).toEqual(['POSITION_INCOMPLETE']);
  });

  it('avisa de originales que no lo parecen, del informe médico pendiente y del plazo', () => {
    const base = input();
    const result = validateContractFormalization({
      ...base,
      today: '2026-11-05',
      data: { ...base.data, degreeProof: 'document', medicalStatus: 'appointment' },
      documents: {
        ...base.documents,
        degree: [vdoc('titulo', { originalIsPdf: false })],
        work_history: [vdoc('vida', { authenticity: 'none' })],
      },
    });
    expect(result.errors).toEqual([]);
    expect(codes(result.warnings)).toEqual([
      'DEADLINE_PASSED',
      'ORIGINAL_NOT_ELECTRONIC',
      'ORIGINAL_NOT_SIGNED',
      'MEDICAL_PENDING',
    ]);
  });

  it('contrasta la vida laboral, el nº de la Seguridad Social y el DNI con el perfil', () => {
    const base = input();
    const detected = (socialSecurityNumber: string | null, idNumber: string | null = null) => ({
      detected: { socialSecurityNumber, idNumber, expiresAt: null },
    });
    const result = validateContractFormalization({
      ...base,
      documents: {
        identity: [vdoc('dni', detected(null, '87654321X'))],
        medical: [vdoc('medico', detected('068765432178'))],
        social_security: [vdoc('nss', detected('068765432178'))],
        work_history: [
          vdoc('vida', {
            issuedAt: '2026-09-21',
            authenticity: 'code',
            ...detected('281234567840'),
          }),
        ],
      },
    });
    expect(codes(result.warnings)).toEqual([
      'ID_MISMATCH',
      'SSN_MISMATCH',
      'WORK_HISTORY_OUTDATED',
    ]);
    expect(result.warnings[1]!.message).toContain('06/87654321/78');
    expect(result.warnings[2]!.message).toContain('21/09/2026');

    // Con el mismo número (escrito de otra forma), de hace menos de 30 días y el DNI del perfil.
    const ok = validateContractFormalization({
      ...base,
      profile: { ...base.profile, socialSecurityNumber: '28/12345678/40' },
      documents: {
        ...base.documents,
        identity: [vdoc('dni', detected(null, '12345678-z'))],
        work_history: [
          vdoc('vida', {
            issuedAt: '2026-09-22',
            authenticity: 'code',
            ...detected('281234567840'),
          }),
        ],
      },
    });
    expect(ok.warnings).toEqual([]);
  });

  it('avisa de los documentos de identidad caducados en la fecha del trámite', () => {
    const base = input();
    const result = validateContractFormalization({
      ...base,
      date: '2026-11-15',
      profile: { ...base.profile, citizenship: 'other', passport: 'AB123456' },
      documents: {
        ...base.documents,
        identity: [vdoc('pasaporte', { kind: 'passport', expiresAt: '2026-03-01' })],
        nie: [vdoc('nie', { kind: 'nie', expiresAt: '2026-11-01' })],
        visa: [vdoc('tie', { kind: 'residence_permit', expiresAt: '2026-12-01' })],
      },
    });
    const expiry = result.warnings.filter((issue) => issue.code.startsWith('DOCUMENT_EXPIR'));
    expect(expiry).toEqual([
      {
        code: 'DOCUMENT_EXPIRED',
        message:
          'Tu pasaporte caducó el 01/03/2026. Aporta el pasaporte renovado o el resguardo de la renovación.',
        documentId: 'pasaporte',
        slot: 'identity',
      },
      {
        code: 'DOCUMENT_EXPIRED',
        message:
          'Tu NIE caduca el 01/11/2026, antes de la fecha del trámite (15/11/2026). Aporta el NIE renovado o el resguardo de la renovación.',
        documentId: 'nie',
        slot: 'nie',
      },
      {
        code: 'DOCUMENT_EXPIRES_SOON',
        message:
          'Tu permiso de residencia caduca pronto, el 01/12/2026. Si lo renuevas antes de presentar el trámite, aporta el nuevo.',
        documentId: 'tie',
        slot: 'visa',
      },
    ]);
  });

  it('no deja presentar un original de más de 10 MB', () => {
    const base = input();
    const result = validateContractFormalization({
      ...base,
      documents: { ...base.documents, work_history: [vdoc('vida', { originalSize: 12e6 })] },
    });
    expect(codes(result.errors)).toEqual(['ORIGINAL_TOO_BIG']);
  });
});
