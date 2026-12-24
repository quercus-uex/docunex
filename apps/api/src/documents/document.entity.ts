import type {
  DocumentAnalysis,
  DocumentAuthenticity,
  DocumentKind,
  DocumentStatus,
} from '@docunex/shared';
import { Column, Entity, Unique } from 'typeorm';
import { UserOwnedEntity } from '../common/user-owned.entity.js';

@Entity('documents')
@Unique(['userId', 'sha256'])
export class Document extends UserOwnedEntity {
  /** Nombre legible; es el que aparece en la hoja índice. */
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 32, default: 'other' })
  kind: DocumentKind;

  @Column({ type: 'varchar', length: 255 })
  originalFilename: string;

  @Column({ type: 'varchar', length: 100 })
  originalMime: string;

  @Column({ type: 'integer' })
  originalSize: number;

  @Column({ type: 'varchar', length: 500 })
  originalKey: string;

  /**
   * Del fichero original, para detectar duplicados. En un documento unido a partir de varios
   * ficheros, el de la lista de los de cada fichero, en su orden (`combinedSha256`).
   */
  @Column({ type: 'char', length: 64 })
  sha256: string;

  /** Versión normalizada a PDF, la que se ensambla en el expediente. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  pdfKey: string | null;

  @Column({ type: 'integer', nullable: true })
  pdfSize: number | null;

  @Column({ type: 'integer', nullable: true })
  pageCount: number | null;

  /** Si se puede verificar como original electrónico; `null` si no es PDF o no se sabe. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  authenticity: DocumentAuthenticity | null;

  @Column({ type: 'date', nullable: true })
  issuedAt: string | null;

  /** Caducidad de un documento de identidad o de residencia, confirmada por el usuario. */
  @Column({ type: 'date', nullable: true })
  expiresAt: string | null;

  /**
   * Cuándo decidió el usuario la caducidad (puso una fecha o la dejó vacía a propósito). Hasta
   * entonces, la leída en el documento sigue sirviendo para avisar (`pendingReadExpiry`).
   */
  @Column({ type: 'timestamptz', nullable: true })
  expiryReviewedAt: Date | null;

  /** Lo que se deduce de su texto (tipo, nombre, fecha, nº de la Seguridad Social, DNI). */
  @Column({ type: 'jsonb', nullable: true })
  analysis: DocumentAnalysis | null;

  /** sha256 de la huella del contenido (`contentFingerprint`), para reconocer otras versiones. */
  @Column({ type: 'char', length: 64, nullable: true })
  fingerprint: string | null;

  /** Cuándo revisó el usuario el documento (lo editó o descartó la propuesta): ya no se propone nada. */
  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'varchar', length: 16, default: 'processing' })
  status: DocumentStatus;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;
}
