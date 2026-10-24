import {
  DOCUMENT_KIND_GROUPS,
  DOCUMENT_KIND_LABELS,
  type DocumentAuthenticity,
  type DocumentDto,
} from '@docunex/shared';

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
