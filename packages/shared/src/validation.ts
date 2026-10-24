import { MAX_PACKAGE_BYTES, type PackageFileRole } from './procedures.js';
import type {
  DocumentAuthenticity,
  DocumentDetected,
  DocumentKind,
  DocumentStatus,
} from './documents.js';
import { getMeritType, type MeritType } from './merits/catalog.js';
import { type CvSectionCode, getCvSection } from './merits/cv-sections.js';
import { normalizeDni } from './dni.js';
import { POSITION_CODE_PATTERN } from './positions.js';
import { missingProfileFields, type ProfileData } from './profile.js';

export interface ValidationIssue {
  code: string;
  message: string;
  meritId?: string;
  documentId?: string;
  /** Hueco de documentos del trámite al que se refiere. */
  slot?: string;
}

/** Documento tal como lo necesitan las reglas. */
export interface ValidationDocument {
  id: string;
  name: string;
  kind: DocumentKind;
  status: DocumentStatus;
  pdfSize: number | null;
  /** El fichero subido es un PDF (puede ser un documento electrónico original). */
  originalIsPdf: boolean;
  originalSize: number;
  /** Firma electrónica, código de verificación o nada; `null` si no se ha comprobado. */
  authenticity: DocumentAuthenticity | null;
  /** Fecha de expedición, si se conoce. */
  issuedAt: string | null;
  /** Datos personales encontrados en su texto. */
  detected: DocumentDetected;
}

export interface ValidationMerit {
  id: string;
  type: MeritType;
  data: unknown;
  cvSection: CvSectionCode;
  summary: string;
  documents: ValidationDocument[];
}

/** Lo que necesitan las reglas de la solicitud PCI. */
export interface PciValidationInput {
  profile: Parameters<typeof missingProfileFields>[0] & Pick<ProfileData, 'degreeVerifications'>;
  /** Copia del DNI del perfil. */
  idDocument: ValidationDocument | null;
  position: { code: string; resolutionDate: string | null };
  date: string | null;
  requirementDocuments: ValidationDocument[];
  /** Méritos seleccionados. */
  merits: ValidationMerit[];
}

export interface ValidationResult {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  /** Tamaño estimado del expediente en bytes. */
  sizeEstimate: number;
  /** Documentos más pesados del expediente, de mayor a menor (presupuesto de tamaño). */
  largestDocuments: { id: string; name: string; size: number }[];
  /** Ficheros previstos y su tamaño estimado, si el trámite se presenta en varios. */
  files?: { title: string; role: PackageFileRole; sizeEstimate: number }[];
  /** Hay un expediente generado y los datos han cambiado desde entonces: hay que volver a generarlo. */
  outdated?: boolean;
}

/** Cuántos documentos se desglosan en el presupuesto de tamaño. */
const LARGEST_DOCUMENTS = 5;

/** Margen para las partes generadas (Anexo III, CV, hoja índice y separadores). */
const GENERATED_PARTS_BYTES = 300_000;

export const DOCUMENT_STATUS_MESSAGES: Partial<Record<DocumentStatus, string>> = {
  processing: 'todavía se está procesando',
  error: 'tiene un error de procesado',
};

/**
 * Aviso si el DNI/NIE leído en el documento no es el del perfil: puede ser el documento de otra
 * persona o una errata en el perfil.
 */
export function idMismatchWarning(
  document: ValidationDocument,
  dni: string | null,
): ValidationIssue | null {
  const detected = document.detected.idNumber;
  if (!detected || !dni || normalizeDni(dni) === normalizeDni(detected)) return null;
  return {
    code: 'ID_MISMATCH',
    message: `En "${document.name}" figura el DNI/NIE ${detected} y en tu perfil, ${dni}: comprueba que el documento es tuyo o corrige el DNI/NIE del perfil.`,
    documentId: document.id,
  };
}

/** Reglas de §10 del plan para la solicitud PCI: los errores impiden generar; los avisos, no. */
export function validatePciApplication(input: PciValidationInput): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const missing = missingProfileFields(input.profile);
  if (missing.length > 0) {
    errors.push({
      code: 'PROFILE_INCOMPLETE',
      message: `Completa el perfil: falta ${missing.join(', ')}.`,
    });
  }
  if (!POSITION_CODE_PATTERN.test(input.position.code)) {
    errors.push({
      code: 'POSITION_CODE',
      message: 'El código de la plaza no tiene el formato IN123456.',
    });
  }
  if (!input.position.resolutionDate) {
    errors.push({
      code: 'POSITION_RESOLUTION_DATE',
      message: `Indica la fecha de resolución de la plaza ${input.position.code}.`,
    });
  }
  if (!input.date) {
    errors.push({ code: 'APPLICATION_DATE', message: 'Indica la fecha de la solicitud.' });
  }

  // Documentos que irán en el expediente, cada uno una vez.
  const documents = new Map<string, ValidationDocument>();
  for (const document of [
    ...(input.idDocument ? [input.idDocument] : []),
    ...input.requirementDocuments,
    ...input.merits.flatMap((merit) => merit.documents),
  ]) {
    documents.set(document.id, document);
  }
  for (const document of documents.values()) {
    const problem = DOCUMENT_STATUS_MESSAGES[document.status];
    if (problem) {
      errors.push({
        code: 'DOCUMENT_NOT_READY',
        message: `El documento "${document.name}" ${problem}.`,
        documentId: document.id,
      });
    }
  }

  const idMismatch = input.idDocument && idMismatchWarning(input.idDocument, input.profile.dni);
  if (idMismatch) warnings.push(idMismatch);

  for (const merit of input.merits) {
    const def = getMeritType(merit.type);
    if (!def.schema.safeParse(merit.data).success) {
      errors.push({
        code: 'MERIT_INVALID',
        message: `Revisa los datos del mérito "${merit.summary}".`,
        meritId: merit.id,
      });
    }
    if (merit.documents.length === 0) {
      errors.push({
        code: 'MERIT_WITHOUT_DOCUMENTS',
        message: `El mérito "${merit.summary}" no tiene justificantes.`,
        meritId: merit.id,
      });
    }
    if (
      merit.type === 'academic_record' &&
      !merit.documents.some((document) => document.kind === 'transcript')
    ) {
      warnings.push({
        code: 'ACADEMIC_RECORD_WITHOUT_TRANSCRIPT',
        message: `El mérito 2.a "${merit.summary}" no tiene ninguna certificación académica entre sus justificantes.`,
        meritId: merit.id,
      });
    }
  }

  const bySection = new Map<CvSectionCode, number>();
  for (const merit of input.merits) {
    bySection.set(merit.cvSection, (bySection.get(merit.cvSection) ?? 0) + 1);
  }
  for (const [code, count] of bySection) {
    const section = getCvSection(code);
    if (section.single && count > 1) {
      warnings.push({
        code: 'SECTION_SINGLE_ENTRY',
        message: `La plantilla prevé una sola entrada en ${section.label} ${section.title} y hay ${count} seleccionadas.`,
      });
    }
  }

  if (input.merits.length === 0) {
    warnings.push({ code: 'NO_MERITS', message: 'No has seleccionado ningún mérito.' });
  }
  if (input.requirementDocuments.length === 0) {
    warnings.push({
      code: 'NO_REQUIREMENT_DOCUMENTS',
      message:
        'El bloque 5 (documentos justificativos de los requisitos) está vacío: suele llevar el título y la certificación académica.',
    });
  }
  if (
    !input.requirementDocuments.some(
      (document) => document.kind === 'degree' || document.kind === 'degree_recognition',
    ) &&
    input.profile.degreeVerifications.length === 0
  ) {
    warnings.push({
      code: 'NO_DEGREE_PROOF',
      message:
        'No hay ningún título (ni homologación) en el bloque 5 ni códigos QR de verificación en el perfil: la titulación quedaría sin acreditar.',
    });
  }

  const sizeEstimate =
    GENERATED_PARTS_BYTES +
    [...documents.values()].reduce((total, document) => total + (document.pdfSize ?? 0), 0);
  if (sizeEstimate > MAX_PACKAGE_BYTES) {
    warnings.push({
      code: 'SIZE_ESTIMATE_OVER_LIMIT',
      message: `El expediente ocupará unos ${(sizeEstimate / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB y RedSara admite 10 MB por fichero. Al generarlo se recomprimirán las imágenes de los documentos más pesados.`,
    });
  }
  const largestDocuments = [...documents.values()]
    .map((document) => ({ id: document.id, name: document.name, size: document.pdfSize ?? 0 }))
    .sort((a, b) => b.size - a.size)
    .slice(0, LARGEST_DOCUMENTS);

  return { errors, warnings, sizeEstimate, largestDocuments };
}
