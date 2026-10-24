import { type DocumentDetected, type DocumentDto, documentSuggestion } from '@docunex/shared';
import type { Document } from './document.entity.js';

export type DocumentUsage = DocumentDto['usage'];

const NO_USAGE: DocumentUsage = { merits: 0, procedures: 0, idDocument: false };

/** Nº de la Seguridad Social y DNI/NIE leídos en el texto del documento. */
export function documentDetected(document: Pick<Document, 'analysis'>): DocumentDetected {
  return {
    socialSecurityNumber: document.analysis?.socialSecurityNumber ?? null,
    idNumber: document.analysis?.idNumber ?? null,
  };
}

export function toDocumentDto(
  document: Document,
  usage: DocumentUsage = NO_USAGE,
  newerVersionId: string | null = null,
): DocumentDto {
  return {
    id: document.id,
    name: document.name,
    kind: document.kind,
    originalFilename: document.originalFilename,
    originalMime: document.originalMime,
    originalSize: document.originalSize,
    sha256: document.sha256,
    pdfSize: document.pdfSize,
    pageCount: document.pageCount,
    issuedAt: document.issuedAt,
    status: document.status,
    errorMessage: document.errorMessage,
    authenticity: document.authenticity,
    usage,
    // Una vez revisado (editado o descartada la propuesta), no se vuelve a proponer nada.
    suggestion: document.reviewedAt ? null : documentSuggestion(document, document.analysis),
    detected: documentDetected(document),
    newerVersionId,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
