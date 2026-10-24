import {
  type DocumentDetected,
  type DocumentDto,
  documentSuggestion,
  pendingReadExpiry,
} from '@docunex/shared';
import type { Document } from './document.entity.js';

export type DocumentUsage = DocumentDto['usage'];

const NO_USAGE: DocumentUsage = { merits: 0, procedures: 0, idDocument: false };

/**
 * Nº de la Seguridad Social, DNI/NIE y caducidad leídos en el texto del documento. La caducidad leída
 * deja de contar en cuanto el usuario decide la caducidad (pone una fecha o la deja vacía), no al
 * revisar otros datos del documento.
 */
export function documentDetected(
  document: Pick<Document, 'analysis' | 'expiresAt' | 'expiryReviewedAt'>,
): DocumentDetected {
  return {
    socialSecurityNumber: document.analysis?.socialSecurityNumber ?? null,
    idNumber: document.analysis?.idNumber ?? null,
    expiresAt: pendingReadExpiry(
      { expiresAt: document.expiresAt, expiryReviewed: document.expiryReviewedAt !== null },
      document.analysis?.expiresAt,
    ),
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
    expiresAt: document.expiresAt,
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
