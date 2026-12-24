import { z } from 'zod';
import { isoDateSchema, nullableFormat, nullableText } from '../common.js';
import type { DocumentKind } from '../documents.js';
import type { Citizenship } from '../profile.js';

/**
 * Formalización del contrato tras ser propuesto/a para una plaza: documentación que pide el Servicio
 * de Gestión de Recursos Humanos de la Investigación de la UEx ("Instrucciones y documentación a
 * entregar para la contratación del PCI laboral", plazo de 10 días hábiles desde el día siguiente a
 * la publicación del acta).
 */

/** Página del servicio con las instrucciones y los impresos. */
export const CONTRACT_INFO_URL =
  'https://rrhhinvestigacion.unex.es/funciones/contratacion-incorporacion-pci-t-a/contratacion-incorporacion-p-i/contratacion-de-p-c-i-2/';

/** Plazo para presentar la documentación, en días hábiles desde el día siguiente al acta. */
export const CONTRACT_DEADLINE_BUSINESS_DAYS = 10;

/** Cita previa para el reconocimiento médico (Servicio de Prevención de Riesgos Laborales). */
export const MEDICAL_APPOINTMENT_URLS = {
  caceres:
    'https://forms.office.com/pages/responsepage.aspx?id=i8Q5CzKSqEirxNGYcqnHe3sQLUvgqeVEpn2ujM-FoVBURjMyMDVVVUkwQTVIT05ZUlJEMzJEWDdTRi4u&route=shorturl',
  badajoz:
    'https://forms.office.com/pages/responsepage.aspx?id=i8Q5CzKSqEirxNGYcqnHe3sQLUvgqeVEpn2ujM-FoVBUNFBWT09VUDRGNkhaUlpUSEoxRUpLWExVWC4u&route=shorturl',
} as const;

/** Tipo de contrato: decide qué documentos se exigen (puntos 8 y 9 de las instrucciones). */
export const CONTRACT_TYPES = ['pci', 'predoctoral', 'postdoctoral_access'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
  pci: 'Personal Científico e Investigador (PCI)',
  predoctoral: 'Personal investigador predoctoral en formación',
  postdoctoral_access: 'Contrato de acceso de personal investigador doctor',
};

export const MEDICAL_STATUSES = ['report', 'appointment'] as const;
export type MedicalStatus = (typeof MEDICAL_STATUSES)[number];

export const MEDICAL_STATUS_LABELS: Record<MedicalStatus, string> = {
  report: 'Tengo el informe médico de aptitud',
  appointment: 'Todavía no: aporto el justificante de haber pedido cita previa',
};

export const DEGREE_PROOFS = ['uex_authorization', 'document'] as const;
export type DegreeProof = (typeof DEGREE_PROOFS)[number];

export const DEGREE_PROOF_LABELS: Record<DegreeProof, string> = {
  uex_authorization:
    'Mi título es de la UEx: autorizo que lo consulten (no hace falta aportar copia)',
  document: 'Aporto el título como documento electrónico original o copia auténtica',
};

/** Otra actividad pública o privada que se sigue desempeñando (declaración jurada, apartado 3). */
export const otherActivitySchema = z.object({
  activity: z.string().trim().min(1, 'Describe la actividad').max(255),
  /** "Con destino en". */
  destination: nullableText(255),
  /** Órgano que concedió la compatibilidad. */
  authorizedBy: nullableText(255),
  authorizationDate: nullableFormat(isoDateSchema),
});

export type OtherActivity = z.output<typeof otherActivitySchema>;

/** Datos propios del trámite (`procedures.data`). */
export const contractDataSchema = z.object({
  contractType: z.enum(CONTRACT_TYPES),
  /** Categoría de la plaza tal como figura en la convocatoria. */
  category: nullableText(255),
  /** Localidad de la firma de los impresos ("Badajoz/Cáceres, a …"). */
  place: nullableText(100),
  /** Publicación del acta de la comisión: empieza a contar el plazo. */
  minutesDate: nullableFormat(isoDateSchema),
  medicalStatus: z.enum(MEDICAL_STATUSES),
  degreeProof: z.enum(DEGREE_PROOFS),
  /** Título obtenido en el extranjero: hace falta la homologación o declaración de equivalencia. */
  foreignDegree: z.boolean(),
  /** Ha trabajado en otra universidad pública u organismo público de investigación. */
  previousPublicEmployment: z.boolean(),
  /** Otra actividad que sigue desempeñando, o `null` si no hay ninguna (declaración jurada). */
  otherActivity: otherActivitySchema.nullable(),
});

export type ContractDataInput = z.input<typeof contractDataSchema>;
export type ContractData = z.output<typeof contractDataSchema>;

export const DEFAULT_CONTRACT_DATA: ContractData = {
  contractType: 'pci',
  category: CONTRACT_TYPE_LABELS.pci,
  place: null,
  minutesDate: null,
  medicalStatus: 'report',
  degreeProof: 'uex_authorization',
  foreignDegree: false,
  previousPublicEmployment: false,
  otherActivity: null,
};

/** Impresos que genera DocUNEx. */
export const CONTRACT_FORMS = [
  'formalization_request',
  'degree_authorization',
  'incompatibility_declaration',
  'administrative_data',
  'irpf_145',
] as const;
export type ContractForm = (typeof CONTRACT_FORMS)[number];

export interface ContractFormInfo {
  title: string;
  description: string;
  /** La declaración jurada no se firma ni se fecha: se hace al formalizar el contrato. */
  signed: boolean;
}

export const CONTRACT_FORM_INFO: Record<ContractForm, ContractFormInfo> = {
  formalization_request: {
    title: 'Solicitud de formalización del contrato',
    description: 'Portada: tus datos, la plaza y la relación de documentos que se adjuntan.',
    signed: true,
  },
  degree_authorization: {
    title: 'Autorización para consultar los títulos de la UEx',
    description: 'Sustituye a la copia del título si lo expidió la Universidad de Extremadura.',
    signed: true,
  },
  incompatibility_declaration: {
    title: 'Declaración jurada de incompatibilidades (Ley 53/1984)',
    description:
      'Se presenta sin fecha ni firma: se firma en el acto de formalización del contrato.',
    signed: false,
  },
  administrative_data: {
    title: 'Datos administrativos y económicos (impreso nº 11)',
    description: 'Datos personales, familiares, de la Seguridad Social y bancarios para la nómina.',
    signed: true,
  },
  irpf_145: {
    title: 'Modelo 145 (retenciones del IRPF)',
    description: 'Comunicación de datos al pagador para calcular la retención del IRPF.',
    signed: true,
  },
};

/** Huecos de documentos del trámite: cada uno agrupa los documentos que aporta el usuario. */
export const CONTRACT_SLOTS = [
  'identity',
  'nie',
  'visa',
  'medical',
  'social_security',
  'family_book',
  'degree',
  'degree_recognition',
  'doctoral_enrollment',
  'work_history',
  'service_record',
  'teaching_hours',
  'compatibility_request',
  'other',
] as const;
export type ContractSlot = (typeof CONTRACT_SLOTS)[number];

export interface ContractSlotInfo {
  title: string;
  help: string;
  /** Tipo con el que se suben los documentos nuevos desde este hueco. */
  uploadKind: DocumentKind;
  /** Tipos de los documentos que se proponen para este hueco (`slotCandidates`). */
  kinds: readonly DocumentKind[];
  /**
   * Debe ser un documento electrónico original o una copia auténtica electrónica: se presenta tal
   * cual, en su propio fichero, para no invalidar su firma.
   */
  original: boolean;
}

export const CONTRACT_SLOT_INFO: Record<ContractSlot, ContractSlotInfo> = {
  identity: {
    title: 'DNI o documento de identidad',
    help: 'Copia del DNI por las dos caras. Si no tienes nacionalidad española, copia del pasaporte o del documento de identidad de tu país.',
    uploadKind: 'identity',
    kinds: ['identity', 'passport'],
    original: false,
  },
  nie: {
    title: 'NIE',
    help: 'Copia del Número de Identidad de Extranjero.',
    uploadKind: 'nie',
    kinds: ['nie'],
    original: false,
  },
  visa: {
    title: 'Visado',
    help: 'Copia del visado o de la autorización de residencia y trabajo.',
    uploadKind: 'residence_permit',
    kinds: ['residence_permit'],
    original: false,
  },
  medical: {
    title: 'Informe médico de aptitud',
    help: 'Lo expide el Servicio de Prevención de Riesgos Laborales de la UEx tras el reconocimiento médico (Badajoz: Facultad de Ciencias; Cáceres: Edificio de Usos Múltiples). Si la cita es posterior al plazo, aporta el justificante de haberla pedido.',
    uploadKind: 'medical',
    kinds: ['medical'],
    original: false,
  },
  social_security: {
    title: 'Afiliación a la Seguridad Social o mutualidad',
    help: 'Documento en el que conste tu nº de afiliación a la Seguridad Social (lo descargas en la sede electrónica de la Seguridad Social), MUFACE u otra mutualidad.',
    uploadKind: 'social_security',
    kinds: ['social_security'],
    original: false,
  },
  family_book: {
    title: 'Libro de familia',
    help: 'Copia de las páginas del libro de familia con el cónyuge y los hijos.',
    uploadKind: 'family_book',
    kinds: ['family_book'],
    original: false,
  },
  degree: {
    title: 'Título académico',
    help: 'Documento electrónico original o copia auténtica electrónica del título que exige la plaza (no una foto ni un escaneo).',
    uploadKind: 'degree',
    kinds: ['degree'],
    original: true,
  },
  degree_recognition: {
    title: 'Homologación o equivalencia del título',
    help: 'Resolución de homologación o declaración de equivalencia del título extranjero, como documento electrónico original o copia auténtica.',
    uploadKind: 'degree_recognition',
    kinds: ['degree_recognition'],
    original: true,
  },
  doctoral_enrollment: {
    title: 'Matrícula de doctorado',
    help: 'Matrícula en el programa de doctorado o, en su defecto, certificado de admisión expedido por la unidad responsable del programa.',
    uploadKind: 'doctoral_enrollment',
    kinds: ['doctoral_enrollment'],
    original: false,
  },
  work_history: {
    title: 'Informe de vida laboral',
    help: 'Informe de vida laboral actualizado, descargado de la sede electrónica de la Seguridad Social, o certificado de no estar afiliado/a.',
    uploadKind: 'work_history',
    kinds: ['work_history'],
    original: true,
  },
  service_record: {
    title: 'Hoja de servicios',
    help: 'Hoja de servicios o certificado de servicios prestados en otra universidad pública u organismo público de investigación, con los contratos celebrados (documento electrónico original o copia auténtica).',
    uploadKind: 'service_record',
    kinds: ['service_record'],
    original: true,
  },
  teaching_hours: {
    title: 'Certificado de horas de docencia y tutorías',
    help: 'Expedido por el departamento correspondiente. Solo si pides la compatibilidad con otra actividad.',
    uploadKind: 'certificate',
    kinds: [],
    original: false,
  },
  compatibility_request: {
    title: 'Solicitud de compatibilidad',
    help: 'Copia de la solicitud de compatibilidad presentada ante el órgano competente, con el sello del registro de entrada.',
    uploadKind: 'other',
    kinds: [],
    original: false,
  },
  other: {
    title: 'Otros documentos',
    help: 'Cualquier otro documento que quieras adjuntar. Se relacionan por su nombre en la solicitud.',
    uploadKind: 'other',
    kinds: [],
    original: false,
  },
};

/** Circunstancias de las que dependen los documentos exigidos. */
export interface ContractContext {
  data: ContractData;
  citizenship: Citizenship | null;
  /** Hay cónyuge o hijos en el perfil (libro de familia y tabla de familiares). */
  hasSpouseOrChildren: boolean;
}

export type ContractRequirement =
  | { type: 'form'; form: ContractForm; required: true }
  | { type: 'document'; slot: ContractSlot; required: boolean };

/**
 * Documentos e impresos del trámite, en el orden en que se presentan. Los huecos opcionales se
 * incluyen para que el usuario pueda aportar documentos en ellos.
 */
export function contractRequirements({
  data,
  citizenship,
  hasSpouseOrChildren,
}: ContractContext): ContractRequirement[] {
  const requirements: ContractRequirement[] = [
    { type: 'form', form: 'formalization_request', required: true },
    { type: 'document', slot: 'identity', required: true },
  ];
  const doc = (slot: ContractSlot, required: boolean) =>
    requirements.push({ type: 'document', slot, required });
  const form = (form: ContractForm) => requirements.push({ type: 'form', form, required: true });

  if (citizenship === 'eu' || citizenship === 'other') doc('nie', true);
  if (citizenship === 'other') doc('visa', true);
  doc('medical', true);
  doc('social_security', true);
  doc('family_book', hasSpouseOrChildren);
  if (data.degreeProof === 'uex_authorization') form('degree_authorization');
  else doc('degree', true);
  if (data.foreignDegree) doc('degree_recognition', true);
  form('incompatibility_declaration');
  if (data.contractType === 'predoctoral') doc('doctoral_enrollment', true);
  doc('work_history', data.contractType !== 'pci');
  if (data.previousPublicEmployment) doc('service_record', data.contractType !== 'pci');
  form('administrative_data');
  form('irpf_145');
  if (data.otherActivity) {
    doc('teaching_hours', false);
    doc('compatibility_request', false);
  }
  doc('other', false);
  return requirements;
}

/** Huecos de documentos que admite el trámite en sus circunstancias actuales. */
export function contractSlots(context: ContractContext): ContractSlot[] {
  return contractRequirements(context).flatMap((requirement) =>
    requirement.type === 'document' ? [requirement.slot] : [],
  );
}

/** Casillas de la solicitud de formalización, con el texto del impreso. */
export const FORMALIZATION_CHECKS = [
  {
    id: 'identity',
    text: 'Fotocopia del D.N.I. o documento acreditativo de la nacionalidad.',
  },
  {
    id: 'medical',
    text: 'Informe Médico de Aptitud expedido por el Servicio de Prevención de la Universidad de Extremadura.',
  },
  {
    id: 'social_security',
    text: 'Fotocopias del documento de afiliación correspondiente, de alta en el Régimen General de la Seguridad Social, MUFACE o cualquier otra mutualidad.',
  },
  { id: 'family_book', text: 'Fotocopia del Libro de Familia.' },
  {
    id: 'degree',
    text: 'Fotocopia compulsada de la Titulación Académica necesaria para la plaza seleccionada o autorización para la consulta del mismo. Los Títulos Académicos obtenidos en el extranjero, para su reconocimiento en España, deberán haber sido homologados o declarados equivalentes a titulación, conforme a la normativa nacional.',
  },
  {
    id: 'declaration',
    text: 'Declaración jurada/promesa a efectos de la Ley 53/1984, de 26 de diciembre, de Incompatibilidades del personal al servicio de las Administraciones Públicas, y de no haber sido separado, mediante expediente disciplinario, del servicio de cualquier Administración Pública, ni hallarse inhabilitado para el desempeño de funciones públicas por sentencia firme.',
  },
  {
    id: 'work_history',
    text: 'Informe de vida laboral actualizada o en su defecto, certificación expedida por la Tesorería de la Seguridad Social de no estar afiliado a la misma. En el caso de haber estado contratado en otra Universidad, adjuntar Hoja de Servicios / Certificado de Servicios prestados actualizado.',
  },
  {
    id: 'administrative_data',
    text: 'Impreso de recogida de datos administrativos y económicos.',
  },
  {
    id: 'irpf',
    text: 'Impreso para la determinación del Impuesto sobre la Renta de las Personas Físicas.',
  },
  {
    id: 'teaching_hours',
    text: 'Copia del certificado de horas de docencia y tutorías expedido por el Departamento correspondiente (solo en caso de compatibilidad para actividad pública o privada).',
  },
  {
    id: 'compatibility_request',
    text: 'Copia de la solicitud de compatibilidad presentada en el órgano competente, con el sello del registro de entrada (solo en caso de compatibilidad para actividad pública o privada).',
  },
] as const;

export type FormalizationCheck = (typeof FORMALIZATION_CHECKS)[number]['id'];

/** Documento aportado, con lo que necesitan la relación de la solicitud y el reparto en ficheros. */
export interface ContractSlotDocument {
  id: string;
  name: string;
  /** El original es un PDF (puede ser un documento electrónico original). */
  originalIsPdf: boolean;
}

export type ContractSlotDocuments = Partial<Record<ContractSlot, readonly ContractSlotDocument[]>>;

/**
 * Casillas que se marcan en la solicitud y "Otros documentos" que se relacionan, según lo que se
 * adjunta de verdad.
 */
export function formalizationChecklist(
  context: ContractContext,
  documents: ContractSlotDocuments,
): { checked: FormalizationCheck[]; otherDocuments: string[] } {
  const has = (slot: ContractSlot) => (documents[slot]?.length ?? 0) > 0;
  const forms = new Set(
    contractRequirements(context).flatMap((requirement) =>
      requirement.type === 'form' ? [requirement.form] : [],
    ),
  );
  const checked: FormalizationCheck[] = [];
  const otherDocuments: string[] = [];

  if (has('identity') || has('nie') || has('visa')) checked.push('identity');
  if (has('medical')) {
    if (context.data.medicalStatus === 'report') checked.push('medical');
    else {
      otherDocuments.push(
        'Justificante de la cita previa con el Servicio de Prevención (el informe médico de aptitud se aportará en cuanto se disponga de él)',
      );
    }
  }
  if (has('social_security')) checked.push('social_security');
  if (has('family_book')) checked.push('family_book');
  if (has('degree') || forms.has('degree_authorization')) checked.push('degree');
  if (has('degree_recognition')) {
    otherDocuments.push(
      ...documents.degree_recognition!.map((document) => `${document.name} (homologación)`),
    );
  }
  if (forms.has('incompatibility_declaration')) checked.push('declaration');
  if (has('work_history') || has('service_record')) checked.push('work_history');
  if (forms.has('administrative_data')) checked.push('administrative_data');
  if (forms.has('irpf_145')) checked.push('irpf');
  if (has('teaching_hours')) checked.push('teaching_hours');
  if (has('compatibility_request')) checked.push('compatibility_request');
  for (const slot of ['doctoral_enrollment', 'other'] as const) {
    otherDocuments.push(...(documents[slot] ?? []).map((document) => document.name));
  }
  return { checked, otherDocuments };
}

/** Parte de un fichero de salida: un impreso generado o un documento aportado. */
export type ContractFilePart =
  | { type: 'form'; form: ContractForm }
  | { type: 'document'; slot: ContractSlot; documentId: string };

export const CONTRACT_FILE_ROLES = ['signed', 'unsigned', 'original'] as const;
export type ContractFileRole = (typeof CONTRACT_FILE_ROLES)[number];

export interface ContractFilePlan {
  role: ContractFileRole;
  /** Nombre sin el prefijo numérico ni la extensión. */
  title: string;
  parts: ContractFilePart[];
}

/** Ficheros como mucho por asiento en RedSara. */
const MAX_FILES = 5;

/**
 * Reparte el trámite en ficheros para RedSara (5 como mucho):
 *
 * 1. La solicitud con los impresos que se firman y las copias, en un PDF que se firma con AutoFirma.
 * 2. La declaración jurada, aparte porque no se firma.
 * 3. Cada documento electrónico original tal cual, para que su firma siga siendo verificable. Si no
 *    caben, los últimos se unen al primer fichero.
 *
 * Devuelve también los originales que no se han podido presentar tal cual (`merged`), porque no
 * son PDF o porque no caben.
 */
export function planContractFiles(
  context: ContractContext,
  documents: ContractSlotDocuments,
): { files: ContractFilePlan[]; merged: ContractSlotDocument[] } {
  const signed: ContractFilePart[] = [];
  const unsigned: ContractFilePart[] = [];
  const originals: { slot: ContractSlot; document: ContractSlotDocument }[] = [];
  const merged: ContractSlotDocument[] = [];

  for (const requirement of contractRequirements(context)) {
    if (requirement.type === 'form') {
      (CONTRACT_FORM_INFO[requirement.form].signed ? signed : unsigned).push({
        type: 'form',
        form: requirement.form,
      });
      continue;
    }
    const { slot } = requirement;
    for (const document of documents[slot] ?? []) {
      if (CONTRACT_SLOT_INFO[slot].original && document.originalIsPdf) {
        originals.push({ slot, document });
      } else {
        if (CONTRACT_SLOT_INFO[slot].original) merged.push(document);
        signed.push({ type: 'document', slot, documentId: document.id });
      }
    }
  }

  const room = MAX_FILES - 1 - (unsigned.length > 0 ? 1 : 0);
  for (const [index, { slot, document }] of originals.entries()) {
    if (index < room) continue;
    merged.push(document);
    signed.push({ type: 'document', slot, documentId: document.id });
  }

  const files: ContractFilePlan[] = [
    { role: 'signed', title: 'Solicitud de formalización y documentación', parts: signed },
  ];
  if (unsigned.length > 0) {
    files.push({ role: 'unsigned', title: 'Declaración jurada (sin firmar)', parts: unsigned });
  }
  for (const { slot, document } of originals.slice(0, room)) {
    files.push({
      role: 'original',
      title: document.name,
      parts: [{ type: 'document', slot, documentId: document.id }],
    });
  }
  return { files, merged };
}
