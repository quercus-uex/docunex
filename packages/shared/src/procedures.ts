import { z } from 'zod';
import { isoDateSchema, nullableFormat } from './common.js';
import type { DocumentKind } from './documents.js';
import type { PackageBlockNumber } from './package-blocks.js';
import type { PositionDto } from './positions.js';
import {
  CONTRACT_SLOTS,
  type ContractData,
  contractDataSchema,
  type ContractFileRole,
} from './procedures/contract.js';
import type { RegistryEntryDto } from './registry.js';
import type { ValidationIssue } from './validation.js';

/**
 * Trámites: cada uno es un tipo de expediente que DocUNEx prepara para presentarlo en la UEx. Todos
 * cuelgan de una plaza y siguen el mismo ciclo (borrador → generado → registrado → cerrado).
 */
export const PROCEDURE_KINDS = ['pci_application', 'contract_formalization'] as const;
export type ProcedureKind = (typeof PROCEDURE_KINDS)[number];

export interface ProcedureKindInfo {
  label: string;
  /** Nombre corto para listas y migas de pan. */
  shortLabel: string;
  description: string;
  /** Qué se obtiene al generarlo. */
  output: string;
}

export const PROCEDURE_KIND_INFO: Record<ProcedureKind, ProcedureKindInfo> = {
  pci_application: {
    label: 'Solicitud de plaza PCI',
    shortLabel: 'Solicitud PCI',
    description:
      'Participar en el proceso selectivo de una plaza de Personal Científico e Investigador.',
    output:
      'Un único PDF con el Anexo III, el currículum, la hoja índice y los justificantes numerados.',
  },
  contract_formalization: {
    label: 'Formalización del contrato',
    shortLabel: 'Contratación',
    description:
      'Aportar la documentación para la contratación tras haber sido propuesto/a para la plaza.',
    output:
      'La solicitud de formalización, los impresos rellenos (datos administrativos, Modelo 145, declaración jurada…) y tus documentos, repartidos en ficheros para RedSara.',
  },
};

export const PROCEDURE_STATUSES = ['draft', 'generated', 'registered', 'closed'] as const;
export type ProcedureStatus = (typeof PROCEDURE_STATUSES)[number];

export const PROCEDURE_STATUS_LABELS: Record<ProcedureStatus, string> = {
  draft: 'Borrador',
  generated: 'Generado',
  registered: 'Registrado',
  closed: 'Cerrado',
};

/** Un trámite registrado o cerrado ya no se puede modificar. */
export function isProcedureLocked(status: ProcedureStatus): boolean {
  return status === 'registered' || status === 'closed';
}

/** Hueco de documentos de la solicitud PCI: el bloque 5 (requisitos). */
export const PCI_SLOTS = ['requirements'] as const;
export type PciSlot = (typeof PCI_SLOTS)[number];

/** Tipos de los documentos que se proponen para el bloque 5 y tipo con el que se suben. */
export const PCI_REQUIREMENT_KINDS: readonly DocumentKind[] = [
  'degree',
  'degree_recognition',
  'transcript',
];

/** Huecos de documentos de cada tipo de trámite. */
export const PROCEDURE_SLOTS = {
  pci_application: PCI_SLOTS,
  contract_formalization: CONTRACT_SLOTS,
} as const satisfies Record<ProcedureKind, readonly string[]>;

export type ProcedureSlot = (typeof PROCEDURE_SLOTS)[ProcedureKind][number];

export function isProcedureSlot(kind: ProcedureKind, slot: string): boolean {
  return (PROCEDURE_SLOTS[kind] as readonly string[]).includes(slot);
}

/** Datos propios de cada tipo (`procedures.data`). La solicitud PCI no tiene. */
export const PROCEDURE_DATA_SCHEMAS = {
  pci_application: z.object({}),
  contract_formalization: contractDataSchema,
} as const satisfies Record<ProcedureKind, z.ZodType>;

export interface ProcedureDataByKind {
  pci_application: Record<string, never>;
  contract_formalization: ContractData;
}

const MAX_TEXT = 4000;

/** Cuerpo de `POST /procedures`. */
export const createProcedureSchema = z.object({
  kind: z.enum(PROCEDURE_KINDS, 'Tipo de trámite no válido'),
  positionId: z.uuid('Elige una plaza'),
});

export type CreateProcedureInput = z.input<typeof createProcedureSchema>;

/**
 * Cuerpo de `POST /procedures/:id/duplicate`: reutilizar una solicitud PCI para otra convocatoria. La
 * plaza nueva se elige al copiarla; lo propio de la convocatoria (fecha, plazo, textos) no se copia.
 */
export const duplicateProcedureSchema = z.object({
  positionId: z.uuid('Elige la plaza de la nueva convocatoria'),
});

export type DuplicateProcedureInput = z.input<typeof duplicateProcedureSchema>;

/**
 * Cuerpo de `PATCH /procedures/:id`. `data` se fusiona con los datos guardados (las claves que no se
 * envían se conservan) y el resultado se valida con el esquema de su tipo.
 */
export const updateProcedureSchema = z
  .object({
    positionId: z.uuid('Elige una plaza'),
    date: nullableFormat(isoDateSchema),
    deadline: nullableFormat(isoDateSchema),
    expone: z.string().trim().min(1, 'Obligatorio').max(MAX_TEXT, `Máximo ${MAX_TEXT} caracteres`),
    solicita: z
      .string()
      .trim()
      .min(1, 'Obligatorio')
      .max(MAX_TEXT, `Máximo ${MAX_TEXT} caracteres`),
    data: z.record(z.string(), z.unknown()),
  })
  .partial();

export type UpdateProcedureInput = z.input<typeof updateProcedureSchema>;

function orderedIds(max: number, duplicate: string) {
  return z
    .array(z.uuid())
    .max(max, `Máximo ${max} elementos`)
    .refine((ids) => new Set(ids).size === ids.length, duplicate);
}

/** `PUT /procedures/:id/merits`: méritos seleccionados en su orden (dentro de cada apartado). */
export const procedureMeritsSchema = z.object({
  meritIds: orderedIds(500, 'Hay méritos repetidos'),
});

/** `PUT /procedures/:id/documents/:slot`: documentos de un hueco en su orden. */
export const slotDocumentsSchema = z.object({
  documentIds: orderedIds(50, 'Hay documentos repetidos'),
});

export const PACKAGE_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type PackageStatus = (typeof PACKAGE_STATUSES)[number];

/** Límite de RedSara por fichero. */
export const MAX_PACKAGE_BYTES = 10 * 1000 * 1000;

/** Documento acreditativo numerado en un expediente generado. */
export interface NumberedDocumentDto {
  code: number;
  block: 5 | 6;
  documentId: string | null;
  name: string;
  /** Segunda línea de la hoja índice (cuartil de las publicaciones). */
  detail: string | null;
  startPage: number;
  pageCount: number;
  /** Bytes en el expediente. */
  size: number;
  /** Bytes antes de recomprimirlo para no pasar del límite, o `null` si no se ha tocado. */
  originalSize: number | null;
}

/** Bloque (o parte) del fichero principal de un expediente generado. */
export interface PackageBlockLayout {
  /** Nº del bloque del Anexo III en la solicitud PCI; posición de la parte en los demás trámites. */
  number: PackageBlockNumber | number;
  title: string;
  /** Página del separador (o de inicio). */
  startPage: number;
  endPage: number;
}

/** Cómo se presenta cada fichero: `main` es el PDF único de la solicitud PCI. */
export type PackageFileRole = 'main' | ContractFileRole;

export const PACKAGE_FILE_ROLE_LABELS: Record<PackageFileRole, string> = {
  main: 'Firmar con AutoFirma',
  signed: 'Firmar con AutoFirma',
  unsigned: 'Presentar sin firmar',
  original: 'Documento original: adjuntar tal cual',
};

export interface PackageFileDto {
  /** Posición del fichero (0, 1…), que también es su ruta: `/packages/:id/files/:index`. */
  index: number;
  /** Nombre con el que se descarga. */
  filename: string;
  role: PackageFileRole;
  size: number;
  pageCount: number;
}

export interface PackageDto {
  id: string;
  procedureId: string;
  version: number;
  status: PackageStatus;
  /** Paso en curso mientras se genera. */
  progress: string | null;
  /** Suma de todos los ficheros. */
  size: number | null;
  /** Páginas del fichero principal. */
  pageCount: number | null;
  /** Errores de validación o del proceso (si `failed`). */
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  /** Estructura del fichero principal. */
  layout: PackageBlockLayout[];
  files: PackageFileDto[];
  documents: NumberedDocumentDto[];
  createdAt: string;
  finishedAt: string | null;
}

export type PackageSummaryDto = Omit<PackageDto, 'documents' | 'layout'>;

interface ProcedureDtoBase {
  id: string;
  status: ProcedureStatus;
  position: Pick<
    PositionDto,
    'id' | 'code' | 'resolutionDate' | 'title' | 'deadline' | 'area' | 'department' | 'center'
  >;
  /** Fecha que figura en los impresos (solicitud, firma). */
  date: string | null;
  /** Fin del plazo para presentar este trámite. */
  deadline: string | null;
  /** Textos para RedSara. */
  expone: string;
  solicita: string;
  meritIds: string[];
  /** Documentos de cada hueco, en su orden. */
  documents: Partial<Record<string, string[]>>;
  latestPackage: PackageSummaryDto | null;
  /** Asientos registrales, del más antiguo al más reciente. */
  registryEntries: RegistryEntryDto[];
  createdAt: string;
  updatedAt: string;
}

export type ProcedureDto = {
  [K in ProcedureKind]: ProcedureDtoBase & { kind: K; data: ProcedureDataByKind[K] };
}[ProcedureKind];

export type ProcedureDtoOf<K extends ProcedureKind> = Extract<ProcedureDto, { kind: K }>;

/** Nombre del trámite para títulos: "Solicitud de plaza PCI IN123456". */
export function procedureTitle(procedure: Pick<ProcedureDto, 'kind' | 'position'>): string {
  return `${PROCEDURE_KIND_INFO[procedure.kind].label} · ${procedure.position.code}`;
}

/** Textos de RedSara propuestos para un trámite nuevo. */
export function defaultTexts(
  kind: ProcedureKind,
  position: Pick<PositionDto, 'code'>,
): { expone: string; solicita: string } {
  switch (kind) {
    case 'pci_application':
      return {
        expone: `Que desea participar en el proceso selectivo convocado por la Universidad de Extremadura para la contratación de Personal Científico e Investigador (PCI), plaza ${position.code}, y adjunta la solicitud (Anexo III) y la documentación requerida en un único archivo PDF.`,
        solicita: `Su admisión al proceso selectivo de la plaza ${position.code}.`,
      };
    case 'contract_formalization':
      return {
        expone: `Que ha sido propuesto/a para la contratación en la plaza ${position.code} y, en el plazo establecido, adjunta la solicitud de formalización del contrato y la documentación requerida por el Servicio de Gestión de Recursos Humanos de la Investigación.`,
        solicita: `Que se admita la documentación adjunta a efectos de la formalización del contrato de la plaza ${position.code}.`,
      };
  }
}
