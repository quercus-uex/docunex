import { z } from 'zod';
import { isoDateSchema } from './common.js';

export const DOCUMENT_KINDS = [
  'identity',
  'nie',
  'passport',
  'residence_permit',
  'degree',
  'degree_recognition',
  'transcript',
  'certificate',
  'grant_credential',
  'contract',
  'publication',
  'medical',
  'social_security',
  'family_book',
  'doctoral_enrollment',
  'work_history',
  'service_record',
  'other',
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  identity: 'DNI o documento de identidad',
  nie: 'NIE',
  passport: 'Pasaporte',
  residence_permit: 'Visado o permiso de residencia',
  degree: 'Título',
  degree_recognition: 'Homologación de título',
  transcript: 'Certificación académica',
  certificate: 'Certificado',
  grant_credential: 'Credencial de beca',
  contract: 'Contrato',
  publication: 'Publicación',
  medical: 'Informe médico',
  social_security: 'Seguridad Social',
  family_book: 'Libro de familia',
  doctoral_enrollment: 'Matrícula de doctorado',
  work_history: 'Vida laboral',
  service_record: 'Hoja de servicios',
  other: 'Otro',
};

/** Grupos de tipos para filtrar y elegir el tipo sin una lista larga. */
export const DOCUMENT_KIND_GROUPS: readonly { label: string; kinds: readonly DocumentKind[] }[] = [
  {
    label: 'Identidad y familia',
    kinds: ['identity', 'nie', 'passport', 'residence_permit', 'family_book'],
  },
  {
    label: 'Académicos',
    kinds: ['degree', 'degree_recognition', 'transcript', 'doctoral_enrollment'],
  },
  {
    label: 'Trabajo y Seguridad Social',
    kinds: ['work_history', 'social_security', 'service_record', 'contract', 'medical'],
  },
  { label: 'Méritos', kinds: ['certificate', 'grant_credential', 'publication'] },
  { label: 'Otros', kinds: ['other'] },
];

/**
 * Tipos de los que solo vale la versión más reciente (la vida laboral actualizada, el DNI en vigor…):
 * si hay varios, los anteriores se marcan como sustituidos.
 */
export const SINGLE_VERSION_KINDS: readonly DocumentKind[] = [
  'identity',
  'nie',
  'passport',
  'residence_permit',
  'family_book',
  'medical',
  'social_security',
  'work_history',
];

/** Documentos de identidad y de residencia: tienen fecha de caducidad (salvo el DNI permanente). */
export const EXPIRING_KINDS: readonly DocumentKind[] = [
  'identity',
  'nie',
  'passport',
  'residence_permit',
];

/** Días antes de la caducidad en los que se avisa de que un documento caduca pronto. */
export const EXPIRES_SOON_DAYS = 30;

/**
 * Si un documento con fecha de caducidad está caducado (`expired`) o caduca en los próximos
 * `EXPIRES_SOON_DAYS` días (`soon`) en la fecha `reference` (ISO); `null` si está en vigor o no caduca.
 */
export function expiryStatus(
  expiresAt: string | null | undefined,
  reference: string,
): 'expired' | 'soon' | null {
  if (!expiresAt) return null;
  if (expiresAt < reference) return 'expired';
  const soon = new Date(`${reference}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + EXPIRES_SOON_DAYS);
  return expiresAt <= soon.toISOString().slice(0, 10) ? 'soon' : null;
}

/**
 * Caducidad leída en el texto del documento (`read`) que sigue contando para avisar de que parece
 * caducado: mientras el usuario no haya decidido la caducidad, es decir, no haya puesto una fecha ni
 * la haya dejado vacía a propósito (`expiryReviewed`). Editar otros datos del documento (nombre,
 * tipo, fecha de emisión) o descartar la propuesta no cuenta como decidirla: un aviso no cambia nada
 * del documento, y dejar de avisar de un DNI caducado por haberlo renombrado sería peor.
 */
export function pendingReadExpiry(
  document: { expiresAt: string | null; expiryReviewed: boolean },
  read: string | null | undefined,
): string | null {
  if (document.expiresAt || document.expiryReviewed) return null;
  return read ?? null;
}

/**
 * Lo que DocUNEx propone cambiar en un documento tras leer su contenido; cada campo es `null` si no
 * propone nada. El usuario lo acepta o lo descarta: nunca se aplica solo.
 */
export interface DocumentSuggestion {
  kind: DocumentKind | null;
  name: string | null;
  issuedAt: string | null;
  /** Fecha de caducidad (solo en los documentos de identidad y residencia, `EXPIRING_KINDS`). */
  expiresAt: string | null;
}

/** Datos personales encontrados en el texto del documento, para contrastarlos con el perfil. */
export interface DocumentDetected {
  /** Nº de afiliación a la Seguridad Social (12 dígitos, sin separadores). */
  socialSecurityNumber: string | null;
  /** DNI o NIE (sin espacios ni guiones). */
  idNumber: string | null;
  /**
   * Fecha de caducidad leída en el documento, mientras el usuario no haya decidido la caducidad
   * (`pendingReadExpiry`): sirve para avisar de que parece caducado, no para darlo por hecho.
   */
  expiresAt: string | null;
}

/**
 * Cómo se puede comprobar que un PDF es un documento electrónico original o una copia auténtica:
 * lleva firma electrónica incrustada (PAdES), o un código para verificarlo en la sede electrónica que
 * lo emitió (CSV, CEA de la Seguridad Social…), o nada de eso (una foto o un escaneo).
 */
export const DOCUMENT_AUTHENTICITIES = ['signature', 'code', 'none'] as const;
export type DocumentAuthenticity = (typeof DOCUMENT_AUTHENTICITIES)[number];

export const DOCUMENT_STATUSES = ['processing', 'ready', 'error'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export interface DocumentDto {
  id: string;
  name: string;
  kind: DocumentKind;
  originalFilename: string;
  originalMime: string;
  originalSize: number;
  sha256: string;
  pdfSize: number | null;
  pageCount: number | null;
  issuedAt: string | null;
  /** Fecha de caducidad de un documento de identidad o de residencia; `null` si no tiene o no se sabe. */
  expiresAt: string | null;
  status: DocumentStatus;
  errorMessage: string | null;
  /** Si se puede verificar como original electrónico; `null` si no es un PDF o no se sabe. */
  authenticity: DocumentAuthenticity | null;
  /** Dónde se usa, resumido; el detalle está en `GET /documents/:id/usages`. */
  usage: { merits: number; procedures: number; idDocument: boolean };
  /** Propuesta pendiente de revisar, o `null` si no hay ninguna (o ya se aceptó o descartó). */
  suggestion: DocumentSuggestion | null;
  detected: DocumentDetected;
  /**
   * Documento más reciente que parece sustituir a este: del mismo tipo de versión única
   * (`SINGLE_VERSION_KINDS`) o con el mismo contenido salvo fechas y códigos.
   */
  newerVersionId: string | null;
  createdAt: string;
  updatedAt: string;
}

type CandidateDocument = Pick<
  DocumentDto,
  'id' | 'kind' | 'status' | 'issuedAt' | 'createdAt' | 'suggestion' | 'newerVersionId'
>;

/** Fecha con la que se ordenan las versiones de un documento: la de expedición o la de subida. */
export function documentDate(document: Pick<DocumentDto, 'issuedAt' | 'createdAt'>): string {
  return document.issuedAt ?? document.createdAt.slice(0, 10);
}

/** El tipo que propone su contenido (o, si no propone otro, el que tiene) es uno de `kinds`. */
function fitsByContent(document: CandidateDocument, kinds: readonly DocumentKind[]): boolean {
  return kinds.includes(document.suggestion?.kind ?? document.kind);
}

/**
 * Documentos que se pueden proponer para un hueco de un trámite: de alguno de sus tipos (o con ese
 * tipo sugerido), sin error, que no estén ya en el trámite (`exclude`) ni sustituidos por otra versión;
 * primero los que lo son según su contenido y, entre ellos, los más recientes.
 */
export function slotCandidates<D extends CandidateDocument>(
  documents: readonly D[],
  kinds: readonly DocumentKind[],
  exclude: ReadonlySet<string> = new Set(),
): D[] {
  return documents
    .filter(
      (document) =>
        document.status !== 'error' &&
        !document.newerVersionId &&
        !exclude.has(document.id) &&
        (kinds.includes(document.kind) ||
          (document.suggestion?.kind != null && kinds.includes(document.suggestion.kind))),
    )
    .sort(
      (a, b) =>
        // Primero los que, según su contenido, son de verdad de esos tipos.
        Number(fitsByContent(b, kinds)) - Number(fitsByContent(a, kinds)) ||
        documentDate(b).localeCompare(documentDate(a)) ||
        b.createdAt.localeCompare(a.createdAt),
    );
}

/** Tipos de fichero aceptados como justificante, con sus extensiones. */
export const ACCEPTED_UPLOAD_TYPES = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/tiff': ['.tif', '.tiff'],
  'image/webp': ['.webp'],
} as const;

export type AcceptedMimeType = keyof typeof ACCEPTED_UPLOAD_TYPES;

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_UPLOAD_FILES = 20;

export const documentKindSchema = z.enum(DOCUMENT_KINDS);

export const updateDocumentSchema = z
  .object({
    name: z.string().trim().min(1, 'Indica un nombre').max(255),
    kind: documentKindSchema,
    issuedAt: isoDateSchema.nullable(),
    expiresAt: isoDateSchema.nullable(),
  })
  .partial();

export type UpdateDocumentInput = z.input<typeof updateDocumentSchema>;

export const listDocumentsQuerySchema = z.object({
  kind: documentKindSchema.optional(),
  q: z.string().trim().max(100).optional(),
  /** Solo los documentos que no usa ningún mérito, trámite ni el perfil. */
  unused: z.stringbool().optional(),
});

/** Campos del formulario multipart de `POST /documents`, además de `files`. */
export const uploadDocumentsBodySchema = z.object({
  kind: documentKindSchema.optional(),
  /**
   * Une todos los ficheros, en el orden en que se envían, en un único documento (las dos caras del
   * DNI, las páginas del libro de familia fotografiadas una a una…).
   */
  combine: z.stringbool().optional(),
  /** Nombre del documento unido; si no se da, el del primer fichero. */
  name: z.string().trim().min(1).max(255).optional(),
});

/** Resultado de cada fichero de una subida por lotes. */
export type UploadResult =
  | { filename: string; status: 'created'; document: DocumentDto }
  | { filename: string; status: 'duplicate'; document: DocumentDto }
  | { filename: string; status: 'rejected'; error: string };
