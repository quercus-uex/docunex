import {
  type ContractData,
  type ContractSlot,
  type CvSectionCode,
  type DocumentAuthenticity,
  type DocumentDetected,
  type DocumentKind,
  type DocumentStatus,
  type MeritType,
  type PciValidationInput,
  type ProfileDto,
  validateContractFormalization,
  validatePciApplication,
  type ValidationDocument,
  type ValidationResult,
} from '@docunex/shared';
import { isDeepStrictEqual } from 'node:util';

export interface SnapshotDocument {
  id: string;
  name: string;
  kind: DocumentKind;
  status: DocumentStatus;
  pdfKey: string | null;
  pdfSize: number | null;
  pageCount: number | null;
  originalKey: string;
  originalMime: string;
  originalSize: number;
  authenticity: DocumentAuthenticity | null;
  issuedAt: string | null;
  /** Caducidad confirmada (documentos de identidad y de residencia). */
  expiresAt: string | null;
  /** Nº de la Seguridad Social, DNI/NIE y caducidad leídos en su texto. */
  detected: DocumentDetected;
}

export interface SnapshotMerit {
  id: string;
  type: MeritType;
  data: Record<string, unknown>;
  cvSection: CvSectionCode;
  summary: string;
  documents: SnapshotDocument[];
}

export type SnapshotProfile = Omit<ProfileDto, 'updatedAt'>;

/** Instantánea de una solicitud PCI. */
export interface PciSnapshot {
  kind: 'pci_application';
  profile: SnapshotProfile;
  /** Copia del DNI (bloque 2). */
  idDocument: SnapshotDocument | null;
  position: { id: string; code: string; resolutionDate: string | null };
  date: string | null;
  expone: string;
  solicita: string;
  /** Bloque 5, en su orden. */
  requirementDocuments: SnapshotDocument[];
  /** Méritos seleccionados en el orden en que se imprimen en el CV. */
  merits: SnapshotMerit[];
}

/** Instantánea de una formalización del contrato. */
export interface ContractSnapshot {
  kind: 'contract_formalization';
  profile: SnapshotProfile;
  position: {
    id: string;
    code: string;
    title: string | null;
    area: string | null;
    department: string | null;
    center: string | null;
  };
  date: string | null;
  deadline: string | null;
  expone: string;
  solicita: string;
  data: ContractData;
  /** Documentos de cada hueco, en su orden. */
  documents: Partial<Record<ContractSlot, SnapshotDocument[]>>;
}

/**
 * Todo lo que interviene en un expediente, tal como estaba al generarlo. Se guarda con el paquete:
 * editar después el perfil o un mérito no altera lo generado.
 */
export type GenerationSnapshot = PciSnapshot | ContractSnapshot;

export function toValidationDocument(document: SnapshotDocument): ValidationDocument {
  return {
    id: document.id,
    name: document.name,
    kind: document.kind,
    status: document.status,
    pdfSize: document.pdfSize,
    originalIsPdf: document.originalMime === 'application/pdf',
    originalSize: document.originalSize,
    authenticity: document.authenticity,
    issuedAt: document.issuedAt,
    // Las instantáneas anteriores a la caducidad no la tienen.
    expiresAt: document.expiresAt ?? null,
    detected: { ...document.detected, expiresAt: document.detected.expiresAt ?? null },
  };
}

export function toPciValidationInput(snapshot: PciSnapshot, todayIso?: string): PciValidationInput {
  return {
    profile: snapshot.profile,
    idDocument: snapshot.idDocument && toValidationDocument(snapshot.idDocument),
    position: snapshot.position,
    date: snapshot.date,
    today: todayIso,
    requirementDocuments: snapshot.requirementDocuments.map(toValidationDocument),
    merits: snapshot.merits.map((merit) => ({
      ...merit,
      documents: merit.documents.map(toValidationDocument),
    })),
  };
}

/**
 * Datos de los documentos que solo sirven para las reglas, no para lo que se genera: cambian sin
 * que cambie el expediente (al analizar de nuevo un documento, por ejemplo).
 */
const VALIDATION_ONLY_KEYS = new Set(['authenticity', 'detected', 'issuedAt', 'expiresAt']);

/** Lo que interviene en los ficheros generados, tal como se guarda (JSON). */
function generatedContent(snapshot: unknown): unknown {
  const content = JSON.parse(
    JSON.stringify(snapshot, (key, value: unknown) =>
      VALIDATION_ONLY_KEYS.has(key) ? undefined : value,
    ),
  ) as { profile?: Record<string, unknown> };
  // Los familiares y las verificaciones del título se guardan de nuevo (con otro id) cada vez que
  // se guarda el perfil: cuenta su contenido, no su id.
  for (const list of ['familyMembers', 'degreeVerifications']) {
    const items = content.profile?.[list];
    if (Array.isArray(items)) {
      content.profile![list] = items.map(({ id: _id, ...rest }: Record<string, unknown>) => rest);
    }
  }
  return content;
}

/**
 * Si un expediente generado con `generated` sería distinto con los datos de `current`: hay que
 * volver a generarlo para presentar lo que hay ahora.
 */
export function isOutdated(current: GenerationSnapshot, generated: GenerationSnapshot): boolean {
  return !isDeepStrictEqual(generatedContent(current), generatedContent(generated));
}

/** Fecha de hoy en España, en ISO. */
export function today(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
}

/** Reglas del tipo de trámite sobre la instantánea. */
export function validateSnapshot(snapshot: GenerationSnapshot): ValidationResult {
  switch (snapshot.kind) {
    case 'pci_application':
      return validatePciApplication(toPciValidationInput(snapshot, today()));
    case 'contract_formalization':
      return validateContractFormalization({
        profile: snapshot.profile,
        position: snapshot.position,
        date: snapshot.date,
        deadline: snapshot.deadline,
        data: snapshot.data,
        documents: Object.fromEntries(
          Object.entries(snapshot.documents).map(([slot, documents]) => [
            slot,
            (documents ?? []).map(toValidationDocument),
          ]),
        ),
        today: today(),
      });
  }
}
