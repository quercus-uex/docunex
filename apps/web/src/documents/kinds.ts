import {
  DOCUMENT_KIND_GROUPS,
  DOCUMENT_KIND_LABELS,
  type DocumentAuthenticity,
  type DocumentDto,
  type DocumentKind,
  EXPIRING_KINDS,
} from '@docunex/shared';
import { todayIso } from '../utils/format';

/** Tipos agrupados para un selector, en lugar de una lista larga. */
export const GROUPED_KIND_OPTIONS = DOCUMENT_KIND_GROUPS.map((group) => ({
  group: group.label,
  items: group.kinds.map((kind) => ({ value: kind, label: DOCUMENT_KIND_LABELS[kind] })),
}));

/** Qué significa que un documento lleve firma electrónica o código de verificación. */
export const AUTHENTICITY_HELP: Record<Exclude<DocumentAuthenticity, 'none'>, string> = {
  signature:
    'Lleva firma electrónica incrustada: es un documento electrónico original o una copia auténtica.',
  code: 'Lleva un código de verificación (CSV) para comprobarlo en la sede electrónica que lo emitió.',
};

/** Documentos con una propuesta pendiente de revisar (ya procesados). */
export function documentsToReview(documents: readonly DocumentDto[]): DocumentDto[] {
  return documents.filter(
    (document) => document.suggestion != null && document.status !== 'processing',
  );
}

/**
 * Tipos que suelen tener varias páginas sueltas (anverso y reverso, páginas del libro de familia): al
 * subir varias fotos o ficheros para ellos, se propone unirlos en un documento.
 */
export const MULTI_PAGE_KINDS: readonly DocumentKind[] = [
  'identity',
  'nie',
  'passport',
  'residence_permit',
  'family_book',
];

/** Documento de identidad o de residencia con una caducidad (confirmada) ya pasada. */
export function isExpired(document: Pick<DocumentDto, 'kind' | 'expiresAt'>): boolean {
  return (
    EXPIRING_KINDS.includes(document.kind) &&
    document.expiresAt !== null &&
    document.expiresAt < todayIso()
  );
}
