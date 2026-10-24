import { z } from 'zod';
import { meritInputSchema } from './api.js';
import { getMeritType, type MeritType } from './catalog.js';
import { type CvSectionCode, cvSectionPath } from './cv-sections.js';
import { isVisible } from './fields.js';

/** Máximo de méritos en un `POST /merits/bulk`. */
export const MAX_BULK_MERITS = 300;

/** Cuerpo de `POST /merits/bulk`: se crean todos o ninguno. */
export const bulkMeritsInputSchema = z.object({
  merits: z
    .array(meritInputSchema)
    .min(1, 'No hay méritos que añadir')
    .max(MAX_BULK_MERITS, `Máximo ${MAX_BULK_MERITS} méritos a la vez`),
});

export type BulkMeritsInput = z.input<typeof bulkMeritsInputSchema>;

/** Campo que falta (o que no se pudo leer) en una propuesta. */
export interface MissingField {
  field: string;
  label: string;
}

/**
 * Mérito propuesto a partir de un documento importado (p. ej. el CVN). No se guarda nada hasta que
 * el usuario lo acepta.
 */
export interface MeritProposal {
  /** Identificador dentro de esta importación. */
  key: string;
  type: MeritType;
  /** Datos propuestos. Lo que no se pudo leer queda a `null`. */
  data: Record<string, unknown>;
  /** Campos que hay que completar antes de guardarlo; vacío si se puede añadir tal cual. */
  missing: MissingField[];
  /** Apartado del CV; si depende de un dato que falta, el apartado que agrupa las opciones. */
  cvSection: CvSectionCode;
  /** Título corto para el listado. */
  title: string;
  year: number | null;
  /** Mérito del usuario que parece el mismo. */
  duplicateOf: string | null;
  /** Detalles para el desplegable de la revisión. */
  details: string[];
}

export interface MeritImportDto {
  proposals: MeritProposal[];
  /** Lo que no se ha propuesto, agrupado por motivo. */
  skipped: { reason: string; count: number }[];
}

/** Mérito leído de una fuente externa, antes de validarlo con su tipo. */
export interface MeritCandidate {
  type: MeritType;
  data: Record<string, unknown>;
  /**
   * Campos que la fuente no dice y que el esquema no puede detectar (p. ej. una casilla que por
   * defecto es "No"): se piden al usuario aunque el esquema los acepte.
   */
  unknown?: string[];
  title: string;
  year?: number | null;
  details?: string[];
}

/**
 * Valida un candidato con el esquema de su tipo. Los valores que no son válidos se descartan y,
 * si el campo es obligatorio, se piden como los que faltan.
 */
export function proposeMerit(
  candidate: MeritCandidate,
  key: string,
): Omit<MeritProposal, 'duplicateOf'> {
  const def = getMeritType(candidate.type);
  const draft: Record<string, unknown> = { ...candidate.data };
  let result = def.schema.safeParse(draft);
  for (let attempt = 0; !result.success && attempt < 3; attempt++) {
    let changed = false;
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if (typeof field === 'string' && !isBlank(draft[field])) {
        draft[field] = null;
        changed = true;
      }
    }
    if (!changed) break;
    result = def.schema.safeParse(draft);
  }

  const missingFields = new Set(
    result.success
      ? []
      : result.error.issues.flatMap((issue) =>
          typeof issue.path[0] === 'string' ? [issue.path[0]] : [],
        ),
  );
  for (const field of candidate.unknown ?? []) missingFields.add(field);
  const missing = [...missingFields].map((field) => ({
    field,
    label: def.fieldDefs[field]?.label ?? field,
  }));

  const data = result.success
    ? (result.data as Record<string, unknown>)
    : Object.fromEntries(
        Object.keys(def.fieldDefs).flatMap((field) =>
          draft[field] === undefined ? [] : [[field, draft[field]]],
        ),
      );
  const complete = result.success && missing.length === 0;
  const cvSection = complete
    ? def.cvSection(result.data as Parameters<typeof def.cvSection>[0])
    : commonSection(def.sections);
  return {
    key,
    type: candidate.type,
    data,
    missing,
    cvSection,
    title: candidate.title,
    year: candidate.year ?? yearOf(sortDateOf(candidate.type, data)),
    details: candidate.details ?? [],
  };
}

/**
 * Aplica la respuesta del usuario a un dato que faltaba y vuelve a validar la propuesta: puede
 * quedar completa (y en su apartado definitivo) o pedir otros campos que dependen de la respuesta.
 * Los demás datos que faltaban se siguen pidiendo, salvo los que la respuesta oculta.
 */
export function answerProposal(
  proposal: MeritProposal,
  field: string,
  value: unknown,
): MeritProposal {
  const fieldDefs = getMeritType(proposal.type).fieldDefs;
  const data = { ...proposal.data, [field]: value };
  // Lo que ya faltaba se sigue pidiendo, salvo si la respuesta lo oculta.
  const unknown = proposal.missing.flatMap(({ field: other }) => {
    const def = fieldDefs[other];
    return other !== field && (!def || isVisible(def, data)) ? [other] : [];
  });
  const answered = proposeMerit(
    {
      type: proposal.type,
      data,
      unknown,
      title: proposal.title,
      year: proposal.year,
      details: proposal.details,
    },
    proposal.key,
  );
  return { ...answered, duplicateOf: proposal.duplicateOf };
}

/**
 * ¿Es un artículo al que solo le falta saber si la revista está indexada? Se puede responder con
 * un toque: "No" lo completa (4.c.3.b) y "Sí" deja pendientes el índice y el cuartil (4.c.3.a).
 */
export function asksIndexed(proposal: Pick<MeritProposal, 'type' | 'missing'>): boolean {
  return (
    proposal.type === 'article' &&
    proposal.missing.length === 1 &&
    proposal.missing[0]!.field === 'indexed'
  );
}

/** El apartado más interno que contiene a todos (`4.c.3.a` y `4.c.3.b` → `4.c.3`). */
function commonSection(sections: readonly CvSectionCode[]): CvSectionCode {
  const paths = sections.map((code) => cvSectionPath(code).map((section) => section.code));
  let common = paths[0]!;
  for (const path of paths.slice(1)) {
    const length = common.findIndex((code, index) => path[index] !== code);
    if (length !== -1) common = common.slice(0, length);
  }
  return common.at(-1) ?? sections[0]!;
}

function sortDateOf(type: MeritType, data: Record<string, unknown>): string | null {
  try {
    return getMeritType(type).sortDate(data as never);
  } catch {
    return null;
  }
}

function yearOf(date: string | null): number | null {
  return date ? Number(date.slice(0, 4)) : null;
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

// --- Duplicados -------------------------------------------------------------------------------

/** Campos que identifican un mérito de cada tipo, del más al menos característico. */
const IDENTITY_FIELDS: Record<MeritType, readonly string[]> = {
  academic_record: ['degree'],
  doctoral_studies: ['qualifyingMaster', 'doctoralProgram'],
  doctorate: ['thesisTitle'],
  master: ['name'],
  teacher_training: [],
  other_degree: ['degree'],
  language: ['language'],
  grant: ['name'],
  research_stay: ['center'],
  book: ['title'],
  book_chapter: ['chapterTitle'],
  article: ['title'],
  conference_talk: ['title'],
  poster: ['title'],
  project: ['title'],
  thesis_supervision: ['workTitle'],
  art_exhibition: ['title'],
  industry_contract: ['title'],
  patent: ['title'],
  peer_review: ['journal'],
  professional_activity: ['activity'],
};

/** Tipos de los que solo se espera un mérito: si ya hay uno, el importado es el mismo. */
const SINGLE_TYPES: ReadonlySet<MeritType> = new Set(['teacher_training']);

/** Minúsculas, sin tildes ni signos, con los espacios normalizados. */
export function normalizeTitle(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Pares de letras de un texto normalizado, sin espacios, con cuántas veces aparece cada uno. */
interface Bigrams {
  text: string;
  pairs: Map<string, number>;
  /** Total de pares. */
  size: number;
}

function bigrams(text: string): Bigrams {
  const compact = normalizeTitle(text).replace(/ /g, '');
  const pairs = new Map<string, number>();
  for (let i = 0; i < compact.length - 1; i++) {
    const pair = compact.slice(i, i + 2);
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  return { text: compact, pairs, size: Math.max(0, compact.length - 1) };
}

/** Coeficiente de Dice entre dos conjuntos de pares. */
function dice(a: Bigrams, b: Bigrams): number {
  if (a.text === b.text) return a.text === '' ? 0 : 1;
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const [pair, count] of a.pairs) shared += Math.min(count, b.pairs.get(pair) ?? 0);
  return (2 * shared) / (a.size + b.size);
}

/** Parecido entre dos textos de 0 a 1 (coeficiente de Dice sobre pares de letras). */
export function similarity(a: string, b: string): number {
  return dice(bigrams(a), bigrams(b));
}

function normalizeDoi(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  return value
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/, '');
}

function normalizeCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  return value.replace(/[\s-]/g, '').toUpperCase();
}

/** Mínimo parecido de los títulos para considerar que dos méritos son el mismo. */
const SAME_TITLE = 0.88;

interface ComparableMerit {
  type: MeritType;
  data: Record<string, unknown>;
}

/** Lo que identifica un mérito, precalculado para compararlo con muchos. */
interface MeritKey {
  type: MeritType;
  doi: string | null;
  patent: string | null;
  year: number | null;
  /** Pares de letras de cada campo identificativo con valor. */
  titles: Map<string, Bigrams>;
}

function meritKey(merit: ComparableMerit): MeritKey {
  const titles = new Map<string, Bigrams>();
  for (const field of IDENTITY_FIELDS[merit.type]) {
    const value = merit.data[field];
    if (typeof value === 'string') titles.set(field, bigrams(value));
  }
  return {
    type: merit.type,
    doi: normalizeDoi(merit.data.doi),
    patent: normalizeCode(merit.data.applicationNumber),
    year: yearOf(sortDateOf(merit.type, merit.data)),
    titles,
  };
}

function sameKey(a: MeritKey, b: MeritKey, threshold = SAME_TITLE): boolean {
  if (a.type !== b.type) return false;
  if (SINGLE_TYPES.has(a.type)) return true;
  if (a.doi && b.doi) return a.doi === b.doi;
  if (a.patent && a.patent === b.patent) return true;
  if (a.year !== null && b.year !== null && Math.abs(a.year - b.year) > 1) return false;
  for (const [field, title] of a.titles) {
    const other = b.titles.get(field);
    if (!other) continue;
    // El parecido no puede llegar al mínimo si las longitudes son muy distintas.
    if (2 * Math.min(title.size, other.size) < threshold * (title.size + other.size)) {
      return false;
    }
    return dice(title, other) >= threshold;
  }
  return false;
}

/**
 * ¿Es el mismo mérito? Mismo tipo y mismo DOI o nº de solicitud; o títulos casi iguales en años que
 * no se alejan más de uno.
 */
export function isSameMerit(a: ComparableMerit, b: ComparableMerit): boolean {
  return sameKey(meritKey(a), meritKey(b));
}

/**
 * Buscador de duplicados entre muchos méritos: calcula una vez lo que identifica a cada uno.
 * `add` incorpora un mérito más (p. ej. las propuestas ya hechas de una importación). Con
 * `threshold` 1 solo coinciden los títulos iguales salvo mayúsculas, tildes, espacios y signos.
 */
export function duplicateFinder<T extends ComparableMerit>(
  merits: readonly T[] = [],
  threshold = SAME_TITLE,
) {
  const byType = new Map<MeritType, { merit: T; key: MeritKey }[]>();
  const add = (merit: T) => {
    const entries = byType.get(merit.type) ?? [];
    entries.push({ merit, key: meritKey(merit) });
    byType.set(merit.type, entries);
  };
  for (const merit of merits) add(merit);
  return {
    add,
    find(candidate: ComparableMerit): T | undefined {
      const key = meritKey(candidate);
      return byType.get(candidate.type)?.find((entry) => sameKey(key, entry.key, threshold))?.merit;
    },
  };
}

/** Primer mérito existente que parece el mismo que `candidate`. */
export function findDuplicate<T extends ComparableMerit & { id: string }>(
  candidate: ComparableMerit,
  merits: readonly T[],
): T | undefined {
  return duplicateFinder(merits).find(candidate);
}
