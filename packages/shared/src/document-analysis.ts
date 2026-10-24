import { isValidDni, normalizeDni } from './dni.js';
import {
  type DocumentKind,
  type DocumentSuggestion,
  EXPIRING_KINDS,
  SINGLE_VERSION_KINDS,
} from './documents.js';
import { isValidSocialSecurityNumber, normalizeSocialSecurityNumber } from './social-security.js';

/**
 * Lo que DocUNEx deduce de un documento leyendo su texto y su nombre de fichero. Es solo una
 * propuesta: se guarda aparte y el usuario decide si la acepta (`documentSuggestion`).
 */
export interface DocumentAnalysis {
  /** Tipo más probable, o `null` si no hay ninguno claro. */
  kind: DocumentKind | null;
  /** Seguridad del tipo, de 0 a 1. */
  confidence: number;
  /** Nombre propuesto, o `null` si no hay nada mejor que la etiqueta del tipo. */
  name: string | null;
  /** Fecha de expedición o de firma (ISO), o `null` si no se encuentra con seguridad. */
  issuedAt: string | null;
  /**
   * Fecha de caducidad (ISO) de un documento de identidad o de residencia, o `null` si no se
   * encuentra o es permanente. Los análisis anteriores a este campo no lo tienen.
   */
  expiresAt?: string | null;
  /** Nº de afiliación a la Seguridad Social válido encontrado en el texto, sin separadores. */
  socialSecurityNumber: string | null;
  /** DNI o NIE válido encontrado en el texto, normalizado. */
  idNumber: string | null;
}

export interface AnalyzeDocumentInput {
  filename: string;
  /** Texto de cada página (basta con las primeras). Vacío si es una imagen o un escaneo sin texto. */
  pageTexts: readonly string[];
  /** Fecha de hoy (ISO): no se proponen fechas de expedición posteriores. */
  today?: string;
}

/** Seguridad mínima para proponer un tipo. */
export const ANALYSIS_MIN_CONFIDENCE = 0.4;
/** Seguridad mínima para proponer cambiar un tipo que ya eligió el usuario (distinto de `other`). */
const RECLASSIFY_MIN_CONFIDENCE = 0.6;
/** Puntuación mínima del mejor tipo, y la que da seguridad plena si no hay otro cerca. */
const MIN_SCORE = 2;
const STRONG_SCORE = 5;
/** Páginas que se leen: los marcadores están al principio. */
const ANALYZED_PAGES = 3;
/** Texto mínimo (sin números ni códigos) para comparar contenidos. */
const MIN_FINGERPRINT_LENGTH = 200;

/**
 * Quita tildes y pasa a minúsculas carácter a carácter, conservando la longitud del texto para que
 * las posiciones de una coincidencia sirvan también en el original.
 */
function fold(text: string): string {
  return text.replace(/[^\p{ASCII}]|[A-Z]/gu, (char) => {
    const base = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return base.length === char.length ? base : char;
  });
}

type Pattern = readonly [pattern: RegExp | readonly RegExp[], weight: number];

/**
 * Marcadores de cada tipo en el texto (sin tildes, en minúsculas) y su peso. Un patrón formado por
 * varias expresiones solo puntúa si aparecen todas. `certificate` es el tipo genérico: pesa poco
 * para que cualquier tipo concreto lo supere.
 */
const TEXT_PATTERNS: Partial<Record<DocumentKind, readonly Pattern[]>> = {
  work_history: [
    [/informe de vida laboral/, 5],
    [/certificado de no (?:estar|figurar|hallarse) (?:afiliad|de alta|en alta)/, 5],
    [/\bno (?:esta|figura) (?:afiliad|de alta|en alta)/, 3],
    [/situacion(?:es)? de alta|ha figurado (?:en|de) alta|dias de alta/, 1.5],
    [/tesoreria general de la seguridad social/, 1],
  ],
  social_security: [
    [/asignacion de numero de (?:la )?seguridad social/, 5],
    [/numero de (?:la )?seguridad social o (?:numero )?de afiliacion/, 4],
    [
      /documento de afiliacion|tarjeta de afiliacion|resolucion sobre (?:el )?reconocimiento de afiliacion/,
      4,
    ],
    [/\b(?:muface|mugeju|isfas)\b/, 3],
    [/numero de afiliacion/, 2],
    [/tesoreria general de la seguridad social/, 1],
  ],
  medical: [
    [/servicio (?:de )?prevencion/, 3],
    [/reconocimiento (?:medico|inicial|de salud)/, 3],
    [/vigilancia de la salud/, 3],
    [/prevencion de riesgos laborales/, 2],
    [/\baptitud\b|\bapt[oa]\b/, 1.5],
    [/\bcita\b/, 1],
  ],
  identity: [
    [/\bidesp/, 5],
    [/documento nacional de identidad/, 2],
    [[/\bvalidez\b/, /\bsexo\b/], 1],
  ],
  nie: [
    [/certificado de registro de ciudadano de la union/, 5],
    [/numero de identidad de extranjero/, 4],
    [/\bn\.?\s?i\.?\s?e\b/, 1],
  ],
  passport: [
    [/\bp<[a-z]{3}/, 5],
    [/\bpasaporte\b|\bpassport\b|\bpasseport\b/, 2],
  ],
  residence_permit: [
    [/tarjeta de identidad de extranjero/, 5],
    [/autorizacion de (?:estancia|residencia)/, 4],
    [/permiso de residencia|residencia y trabajo/, 3],
    [/\bvisado\b/, 3],
  ],
  family_book: [
    [/libro de familia/, 5],
    [/registro civil/, 1.5],
    [/\bmatrimonio\b/, 1],
  ],
  degree: [
    [/expide (?:el presente|este) titulo/, 5],
    [/ha solicitado la expedicion (?:de su|del) titulo/, 4],
    [/(?:titulo|expedicion)[^.]{0,120}\ben tramite\b/, 2],
    [/certificacion supletoria|(?:supletori|sustitutori)[oa] del titulo/, 4],
    [/titulo universitario oficial/, 3],
    [/titulo de (?:graduad|licenciad|master|doctor|diplomad|ingenier|arquitect)/, 3],
    [/y en su nombre (?:el|la) rector/, 2],
  ],
  degree_recognition: [
    [/\bhomologacion\b/, 4],
    [/declaracion de equivalencia|equivalencia (?:del titulo|a titulacion|a nivel academico)/, 4],
    [/ministerio de (?:ciencia|universidades|educacion)/, 1],
  ],
  transcript: [
    [/certificacion academica/, 4],
    [/expediente academico/, 4],
    [/nota media/, 2],
    [/creditos (?:superados|aprobados|cursados)|superado los creditos/, 1.5],
    [/\bcalificacion(?:es)?\b/, 1.5],
    [/plan de estudios/, 1],
    [/\basignaturas?\b/, 1],
  ],
  doctoral_enrollment: [
    [[/programa de doctorado/, /\bmatricula|\badmision\b|\badmitid[oa]/], 4],
    [/tutela academica/, 2],
    [/programa de doctorado/, 1],
    [/escuela (?:internacional )?de doctorado/, 1],
  ],
  service_record: [
    [/hoja de servicios/, 5],
    [/servicios prestados/, 4],
  ],
  contract: [
    [/contrato de trabajo/, 4],
    [/\besta contratad[oa]/, 4],
    [/\bcontrato (?:comenzo|se inicio|tiene una duracion|finaliza)/, 2],
    [
      /en calidad de (?:administrador|gerente|director|responsable de (?:personal|recursos humanos))/,
      1,
    ],
    [/jornada (?:completa|parcial|laboral)|categoria profesional/, 1],
    [/\bcontrato\b/, 1],
  ],
  grant_credential: [
    [/\bcredencial\b/, 3],
    [[/\b(?:beca|ayuda)s?\b/, /\bconcesion\b|\bconcedid[oa]s?\b/], 3],
    [/\bbecari[oa]\b|\bbeneficiari[oa]\b/, 1.5],
  ],
  publication: [
    [/\bdoi\b|doi\.org|\b10\.\d{4,9}\//, 3],
    [/\babstract\b/, 2],
    [/\bissn\b|\bisbn\b/, 2],
    [/\bkeywords\b|palabras clave/, 2],
    [/\bjournal\b|\bproceedings\b|\bconference\b|\brevista\b/, 1],
    [/\breferences\b|\bbibliografia\b/, 1],
  ],
  certificate: [
    [/justificante de titulaciones/, 3],
    [/\bnivel (?:(?:basico|intermedio|avanzado) )?[abc][12]\b|marco comun europeo/, 2],
    [/\bcertific(?:a|o)\b|hace constar|para que conste/, 1.5],
    [/\bcurso\b|\basistencia\b|\baprovechamiento\b|\bdiploma\b|\bhoras lectivas\b/, 1],
  ],
};

/** Pistas débiles en el nombre del fichero (sin extensión, tildes ni separadores). */
const FILENAME_PATTERNS: Partial<Record<DocumentKind, readonly Pattern[]>> = {
  identity: [[/\bdnie?\b|\bdocumento de identidad\b/, 2.5]],
  nie: [[/\bnie\b/, 2.5]],
  passport: [[/pasaporte|passport/, 2.5]],
  residence_permit: [[/\btie\b|visado|\bvisa\b|residencia/, 2.5]],
  work_history: [[/vida ?laboral/, 2.5]],
  social_security: [[/afiliacion|\bnaf\b|\bnuss\b|seguridad social|muface/, 2.5]],
  medical: [[/medic|reconocimiento|aptitud|\bcita\b/, 2]],
  family_book: [[/libro (?:de )?familia/, 2.5]],
  degree: [[/\btitulo\b|\btitulacion\b/, 2]],
  degree_recognition: [[/homologacion|equivalencia/, 2.5]],
  transcript: [[/expediente|certificacion academica|\bnotas\b|calificaciones/, 2]],
  doctoral_enrollment: [[/doctorado|tutela/, 2]],
  service_record: [[/hoja (?:de )?servicios|servicios prestados/, 2.5]],
  contract: [[/contrato/, 2]],
  grant_credential: [[/credencial|\bbeca\b/, 2]],
  publication: [[/\bpaper\b|\barticulo\b|\barticle\b/, 1.5]],
  certificate: [[/certificado|diploma|\bcurso\b/, 1.5]],
};

function score(text: string, patterns: readonly Pattern[]): number {
  let total = 0;
  for (const [pattern, weight] of patterns) {
    const all = Array.isArray(pattern) ? pattern : [pattern as RegExp];
    if (all.every((expression) => expression.test(text))) total += weight;
  }
  return total;
}

function classify(
  text: string,
  filename: string,
): { kind: DocumentKind | null; confidence: number } {
  const scores = new Map<DocumentKind, number>();
  for (const [kind, patterns] of Object.entries(TEXT_PATTERNS) as [DocumentKind, Pattern[]][]) {
    scores.set(kind, score(text, patterns));
  }
  for (const [kind, patterns] of Object.entries(FILENAME_PATTERNS) as [DocumentKind, Pattern[]][]) {
    scores.set(kind, (scores.get(kind) ?? 0) + score(filename, patterns));
  }
  const [best, second] = [...scores].sort((a, b) => b[1] - a[1]);
  if (!best || best[1] < MIN_SCORE) return { kind: null, confidence: 0 };
  // Seguridad: distancia con el segundo y fuerza absoluta de las pistas.
  const confidence =
    Math.round(
      ((best[1] - (second?.[1] ?? 0)) / best[1]) * Math.min(1, best[1] / STRONG_SCORE) * 100,
    ) / 100;
  return confidence >= ANALYSIS_MIN_CONFIDENCE
    ? { kind: best[0], confidence }
    : { kind: null, confidence };
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MONTH = `(${MONTHS.join('|')}|setiembre)`;

function isoDate(day: number, month: number, year: number): string | null {
  if (year < 100) year += 2000;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  if (year < 1950) return null;
  return date.toISOString().slice(0, 10);
}

function monthNumber(name: string): number {
  return name === 'setiembre' ? 9 : MONTHS.indexOf(name) + 1;
}

/**
 * Formas de expresar la fecha de expedición, de más a menos fiables: la fórmula de firma ("En
 * Cáceres a 30 de julio de 2026", "Badajoz, 3 de mayo de 2026"), la fecha a la que se refiere un informe ("al día 29 de
 * septiembre de 2026") y una fecha numérica rotulada ("Fecha de expedición: 29/09/2026"), que no sea
 * de nacimiento, de alta ni de otro hecho.
 */
const DATE_PATTERNS: readonly (readonly [RegExp, (match: RegExpExecArray) => string | null])[] = [
  [
    new RegExp(
      `(?:,\\s*(?:a\\s+)?|\\ben\\s+[a-z]+(?:\\s+(?:de\\s+)?[a-z]+)?\\s*,?\\s+a\\s+)(\\d{1,2})\\s+de\\s+${MONTH}\\s+(?:de|del)\\s+(\\d{4})\\b`,
      'g',
    ),
    (m) => isoDate(Number(m[1]), monthNumber(m[2]!), Number(m[3])),
  ],
  [
    new RegExp(`\\bal dia\\s+(\\d{1,2})\\s+de\\s+${MONTH}\\s+(?:de|del)\\s+(\\d{4})\\b`, 'g'),
    (m) => isoDate(Number(m[1]), monthNumber(m[2]!), Number(m[3])),
  ],
  [
    /\b(?:fecha(?!\s+de\s+(?:nacimiento|nac\b|alta|baja|efecto|inicio|fin|caducidad|validez|vencimiento|matricula|finalizacion))|expedid[oa] el|emitid[oa] el)\b[^\d]{0,60}?(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g,
    (m) => isoDate(Number(m[1]), Number(m[2]), Number(m[3])),
  ],
];

function findIssueDate(text: string, today: string | undefined): string | null {
  for (const [pattern, toIso] of DATE_PATTERNS) {
    const dates = [...text.matchAll(pattern)]
      .map((match) => toIso(match))
      .filter((date): date is string => date !== null && (!today || date <= today));
    // La fórmula de firma va al final: si hay varias, la más reciente.
    if (dates.length > 0) return dates.sort().at(-1)!;
  }
  return null;
}

/** Valor de un carácter de la zona de lectura mecánica (MRZ) para el dígito de control. */
function mrzValue(char: string): number {
  if (char >= '0' && char <= '9') return Number(char);
  if (char >= 'A' && char <= 'Z') return char.charCodeAt(0) - 55;
  return 0;
}

/** Dígito de control de la MRZ (ICAO 9303): pesos 7, 3, 1. */
function mrzCheckDigit(field: string): number {
  let total = 0;
  for (const [index, char] of [...field].entries()) {
    total += mrzValue(char) * ([7, 3, 1] as const)[index % 3]!;
  }
  return total % 10;
}

/** Caducidades a partir de este año son de un documento permanente (el DNI de los mayores de 70). */
const PERMANENT_FROM_YEAR = 2090;

/**
 * Caducidad que figura en la zona de lectura mecánica (las líneas con `<<<` del reverso del DNI, del
 * TIE, del pasaporte o del visado): nacimiento, sexo y caducidad seguidos, cada fecha con su dígito
 * de control. `undefined` si no hay ninguna válida; `null` si es permanente.
 */
function findMrzExpiry(original: string): string | null | undefined {
  const compact = original.toUpperCase().replace(/\s+/g, '');
  // Con una búsqueda anticipada, las coincidencias pueden solaparse: una serie de cifras anterior no
  // tapa la buena.
  for (const match of compact.matchAll(/(?=(\d{6})(\d)[MFX<](\d{6})(\d))/g)) {
    const [, birth, birthCheck, expiry, expiryCheck] = match;
    if (
      mrzCheckDigit(birth!) !== Number(birthCheck) ||
      mrzCheckDigit(expiry!) !== Number(expiryCheck)
    ) {
      continue;
    }
    const [year, month, day] = [0, 2, 4].map((start) => Number(expiry!.slice(start, start + 2)));
    if (2000 + year! >= PERMANENT_FROM_YEAR) return null;
    const date = isoDate(day!, month!, 2000 + year!);
    if (date) return date;
  }
  return undefined;
}

/** Rótulos de la fecha de caducidad en los documentos de identidad, residencia y viaje. */
const EXPIRY_LABEL =
  /\b(?:valid[oa]s? hasta|validez|fecha de caducidad|caducidad|fecha de vencimiento|date of expiry|expiry date|expiration date|date d.expiration|valid until|vigen(?:te|cia) hasta)\b/g;

/** Meses abreviados en español e inglés (pasaportes: "12 MAY/MAYO 2031"). */
const MONTH_ABBREVIATIONS: Record<string, number> = {
  ene: 1,
  jan: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  aug: 8,
  sep: 9,
  set: 9,
  oct: 10,
  nov: 11,
  dic: 12,
  dec: 12,
};

/** Fechas de un trozo de texto plegado, con el ruido típico del OCR (`12 05 2031`, `12.05.2031`). */
function datesIn(text: string): string[] {
  const dates: string[] = [];
  for (const match of text.matchAll(
    /(?<!\d)(\d{1,2})[ ./-]{1,3}(\d{1,2})[ ./-]{1,3}(\d{4})(?!\d)/g,
  )) {
    const date = isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (date) dates.push(date);
  }
  for (const match of text.matchAll(
    new RegExp(`(?<!\\d)(\\d{1,2})\\s+(?:de\\s+)?${MONTH}\\s+(?:de\\s+)?(\\d{4})\\b`, 'g'),
  )) {
    const date = isoDate(Number(match[1]), monthNumber(match[2]!), Number(match[3]));
    if (date) dates.push(date);
  }
  for (const match of text.matchAll(
    /(?<!\d)(\d{1,2})\s+([a-z]{3})[a-z]*(?:\s*\/\s*[a-z]+)?\s+(\d{4})(?!\d)/g,
  )) {
    const month = MONTH_ABBREVIATIONS[match[2]!];
    const date = month ? isoDate(Number(match[1]), month, Number(match[3])) : null;
    if (date) dates.push(date);
  }
  return dates;
}

/** Texto que se mira tras el rótulo: en algunas tarjetas las fechas van en columnas, más adelante. */
const EXPIRY_WINDOW = 120;

/**
 * Fecha de caducidad de un documento de identidad o de residencia: la de la zona de lectura mecánica
 * si la hay (lleva dígitos de control) o, si no, la que sigue al rótulo ("VÁLIDO HASTA", "VALIDEZ",
 * "Fecha de caducidad / Date of expiry"). Si tras el rótulo hay varias fechas (las tarjetas con los
 * rótulos en una fila y las fechas en la siguiente), la caducidad es la más tardía: va después del
 * nacimiento y de la expedición. "PERMANENTE" o una caducidad de 2090 en adelante: `null`.
 */
function findExpiryDate(text: string, original: string): string | null {
  const mrz = findMrzExpiry(original);
  if (mrz !== undefined) return mrz;
  const candidates: string[] = [];
  for (const label of text.matchAll(EXPIRY_LABEL)) {
    const start = label.index + label[0].length;
    const window = text.slice(start, start + EXPIRY_WINDOW);
    // "VALIDEZ PERMANENTE", "Válido hasta: PERMANENTE".
    if (/^[^\d]{0,30}\bpermanente\b/.test(window)) return null;
    candidates.push(...datesIn(window));
  }
  const latest = candidates.sort().at(-1) ?? null;
  return latest && Number(latest.slice(0, 4)) < PERMANENT_FROM_YEAR ? latest : null;
}

const SSN_CONTEXT = /afiliacion|seguridad social|\bnaf\b|\bnuss\b|\bn\.?\s?s\.?\s?s\b/;

/** Primer nº de la Seguridad Social válido con una referencia a la afiliación poco antes. */
function findSocialSecurityNumber(text: string): string | null {
  for (const match of text.matchAll(/(?<![\d/])(\d{2})[\s/.-]?(\d{8})[\s/.-]?(\d{2})(?![\d/])/g)) {
    const value = normalizeSocialSecurityNumber(match[0]);
    const before = text.slice(Math.max(0, match.index - 150), match.index);
    if (isValidSocialSecurityNumber(value) && SSN_CONTEXT.test(before)) return value;
  }
  return null;
}

/** Primer DNI o NIE válido del texto (en mayúsculas). */
function findIdNumber(text: string): string | null {
  const upper = text.toUpperCase();
  for (const match of upper.matchAll(
    /(?<![\dA-Z])([XYZ][\s-]?\d{7}|\d{2}\.?\d{3}\.?\d{3})[\s-]?([A-Z])(?![\dA-Z])/g,
  )) {
    const value = normalizeDni(match[0]);
    if (isValidDni(value)) return value;
  }
  return null;
}

const LOWERCASE_WORDS = new Set([
  'de',
  'del',
  'en',
  'y',
  'e',
  'la',
  'las',
  'los',
  'el',
  'por',
  'para',
  'a',
  'con',
]);

function titleCase(words: readonly string[]): string {
  return words
    .map((word, index) => {
      const lower = word.toLocaleLowerCase('es');
      return index > 0 && LOWERCASE_WORDS.has(lower)
        ? lower
        : lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1);
    })
    .join(' ');
}

const DEGREE_LEVELS: readonly (readonly [RegExp, string, string])[] = [
  // Expresión sobre el texto plegado, nombre de la titulación y del título.
  [/grado|graduad[oa]/, 'Grado', 'Graduado'],
  [/master(?: universitario)?/, 'Máster Universitario', 'Máster Universitario'],
  [/licenciatura|licenciad[oa]/, 'Licenciatura', 'Licenciado'],
  [/diplomatura|diplomad[oa]/, 'Diplomatura', 'Diplomado'],
  [/doctorado|doctor[a]?/, 'Doctorado', 'Doctor'],
  [/ingenieria tecnica|ingenier[oa] tecnic[oa]/, 'Ingeniería Técnica', 'Ingeniero Técnico'],
  [/ingenieria|ingenier[oa]/, 'Ingeniería', 'Ingeniero'],
];

const DEGREE_STOP = /^(?:por|con|ha|que|cuya|plan|curso|centro|rama|segun|expedido|y\s+ha)$/;

/**
 * Titulación nombrada en el texto ("GRADO EN INGENIERÍA INFORMÁTICA", "Graduado en Física por la
 * Universidad…"): el nivel y la especialidad, o `null`.
 */
function findDegree(original: string, folded: string): { level: number; field: string } | null {
  const keyword = DEGREE_LEVELS.map(([pattern]) => pattern.source).join('|');
  const match = new RegExp(`\\b(${keyword}) en ([^\\d.,;:()\\n]{3,150})`).exec(folded);
  if (!match) return null;
  const level = DEGREE_LEVELS.findIndex(([pattern]) =>
    new RegExp(`^(?:${pattern.source})$`).test(match[1]!),
  );
  const start = match.index + match[1]!.length + 4;
  const rawWords = original
    .slice(start, start + match[2]!.length)
    .trim()
    .split(/\s+/);
  const foldedWords = folded
    .slice(start, start + match[2]!.length)
    .trim()
    .split(/\s+/);
  const keywordText = original.slice(match.index, match.index + match[1]!.length);
  const upper = keywordText === keywordText.toUpperCase();
  const words: string[] = [];
  for (const [index, word] of rawWords.entries()) {
    if (DEGREE_STOP.test(foldedWords[index] ?? '')) break;
    // En un texto en mayúsculas, la titulación acaba en la primera palabra que no lo está.
    if (upper && word !== word.toUpperCase()) break;
    words.push(word);
  }
  while (words.length > 0 && LOWERCASE_WORDS.has(words.at(-1)!.toLowerCase())) words.pop();
  if (words.length === 0 || level < 0) return null;
  return { level, field: titleCase(words) };
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

/** Nombre propuesto según el tipo y el contenido; `null` si no hay nada mejor que la etiqueta. */
function suggestedName(
  kind: DocumentKind | null,
  text: string,
  original: string,
  issuedAt: string | null,
): string | null {
  const degree = () => findDegree(original, text);
  switch (kind) {
    case 'work_history': {
      const base = /no (?:estar|figurar|esta|figura|hallarse) (?:afiliad|de alta|en alta)/.test(
        text,
      )
        ? 'Certificado de no estar afiliado/a a la Seguridad Social'
        : 'Informe de vida laboral';
      return issuedAt ? `${base} (${formatDate(issuedAt)})` : base;
    }
    case 'social_security':
      if (/asignacion de numero/.test(text)) {
        return 'Resolución de asignación del nº de la Seguridad Social';
      }
      if (/\bmuface\b/.test(text)) return 'Documento de afiliación a MUFACE';
      return 'Documento de afiliación a la Seguridad Social';
    case 'medical':
      return /\bcita\b/.test(text)
        ? 'Justificante de cita del reconocimiento médico'
        : 'Informe médico de aptitud';
    case 'nie':
      return /certificado de registro de ciudadano/.test(text)
        ? 'Certificado de registro de ciudadano de la UE'
        : null;
    case 'residence_permit':
      if (/tarjeta de identidad de extranjero/.test(text)) {
        return 'Tarjeta de identidad de extranjero (TIE)';
      }
      if (/\bvisado\b/.test(text)) return 'Visado';
      return /autorizacion de (?:estancia|residencia)/.test(text)
        ? 'Autorización de residencia'
        : null;
    case 'degree': {
      const found = degree();
      const inProgress =
        /ha solicitado la expedicion|en tramite|certificacion supletoria|(?:supletori|sustitutori)[oa] del titulo/.test(
          text,
        );
      if (inProgress) {
        return found
          ? `Certificado de título en trámite (${DEGREE_LEVELS[found.level]![1]} en ${found.field})`
          : 'Certificado de título en trámite';
      }
      return found ? `Título de ${DEGREE_LEVELS[found.level]![2]} en ${found.field}` : null;
    }
    case 'degree_recognition':
      return /declaracion de equivalencia|equivalencia (?:del titulo|a titulacion|a nivel academico)/.test(
        text,
      )
        ? 'Declaración de equivalencia del título'
        : 'Resolución de homologación del título';
    case 'transcript': {
      const found = degree();
      const base = /expediente academico/.test(text)
        ? 'Expediente académico'
        : 'Certificación académica personal';
      return found ? `${base} (${DEGREE_LEVELS[found.level]![1]} en ${found.field})` : base;
    }
    case 'doctoral_enrollment':
      if (/\bmatricula/.test(text)) return 'Matrícula en el programa de doctorado';
      return /\badmision\b|\badmitid[oa]/.test(text)
        ? 'Admisión en el programa de doctorado'
        : null;
    case 'service_record':
      return /hoja de servicios/.test(text)
        ? 'Hoja de servicios'
        : 'Certificado de servicios prestados';
    case 'contract':
      if (/contrato de trabajo/.test(text)) return 'Contrato de trabajo';
      return /\besta contratad[oa]/.test(text)
        ? 'Certificado de empresa de la relación laboral'
        : null;
    case 'certificate':
      if (/justificante de titulaciones no universitarias/.test(text)) {
        return 'Justificante de titulaciones no universitarias';
      }
      if (/justificante de titulaciones universitarias/.test(text)) {
        return 'Justificante de titulaciones universitarias';
      }
      return null;
    default:
      return null;
  }
}

/** Nombre del fichero sin extensión, como nombre inicial de un documento subido. */
export function defaultDocumentName(filename: string): string {
  const base = filename.split(/[/\\]/).at(-1) ?? '';
  const name = base.replace(/\.[^.]*$/, '').trim() || base.trim();
  return (name || 'Documento').slice(0, 255);
}

function foldFilename(filename: string): string {
  return fold(defaultDocumentName(filename))
    .replace(/[_\-.+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Analiza el texto de un documento y su nombre de fichero: tipo probable, nombre y fecha de
 * expedición propuestos, y los números de la Seguridad Social y de DNI/NIE que contiene.
 *
 * Un "certificado de título en trámite" (el que dice que se ha solicitado la expedición del título)
 * se clasifica como `degree`: sustituye al título hasta que se expide y acredita la titulación.
 */
export function analyzeDocument({
  filename,
  pageTexts,
  today,
}: AnalyzeDocumentInput): DocumentAnalysis {
  const original = pageTexts
    .slice(0, ANALYZED_PAGES)
    .join('\n')
    .replace(/[ \t\r\f\v]+/g, ' ');
  const text = fold(original);
  const { kind, confidence } = classify(text, foldFilename(filename));
  const issuedAt = findIssueDate(text, today);
  return {
    kind,
    confidence,
    name: suggestedName(kind, text, original, issuedAt),
    issuedAt,
    expiresAt: findExpiryDate(text, original),
    socialSecurityNumber: findSocialSecurityNumber(text),
    idNumber: findIdNumber(original),
  };
}

/**
 * Huella del contenido de un documento: su texto sin números, fechas, enlaces ni códigos de
 * verificación, para reconocer otra descarga del mismo documento (la vida laboral de otro día, el
 * mismo certificado con otro CSV). `null` si el texto es demasiado corto para compararlo.
 */
export function contentFingerprint(pageTexts: readonly string[]): string | null {
  const text = fold(
    pageTexts
      .join(' ')
      .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
      // Códigos con grupos separados por guiones (CEA, CSV…) y palabras con cifras.
      .replace(/\b[A-Z0-9]{3,}(?:-[A-Z0-9]{3,})+\b/g, ' ')
      .replace(/\S*\d\S*/g, ' '),
  )
    .replace(new RegExp(`\\b(?:${MONTHS.join('|')}|setiembre)\\b`, 'g'), ' ')
    .replace(
      /\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|lun|mar|mie|jue|vie|sab|dom)\b/g,
      ' ',
    )
    .replace(/[^a-z]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length >= MIN_FINGERPRINT_LENGTH ? text : null;
}

/**
 * Lo que se propone cambiar en un documento según su análisis: el tipo, si es otro y hay seguridad
 * (más si el usuario ya eligió uno concreto); el nombre, si sigue siendo el del fichero; la fecha,
 * si no tiene; y la caducidad, si es (o se propone que sea) un documento de identidad o de residencia
 * sin ella. `null` si no hay nada que proponer.
 */
export function documentSuggestion(
  document: {
    kind: DocumentKind;
    name: string;
    issuedAt: string | null;
    expiresAt?: string | null;
    originalFilename: string;
  },
  analysis: DocumentAnalysis | null,
): DocumentSuggestion | null {
  if (!analysis) return null;
  // "Otro" y "Certificado" son genéricos: basta la seguridad mínima para proponer uno concreto.
  const generic = document.kind === 'other' || document.kind === 'certificate';
  const minConfidence = generic ? ANALYSIS_MIN_CONFIDENCE : RECLASSIFY_MIN_CONFIDENCE;
  const kind =
    analysis.kind &&
    analysis.kind !== document.kind &&
    analysis.confidence >= minConfidence &&
    // El tipo genérico no sustituye a uno concreto.
    !(analysis.kind === 'certificate' && document.kind !== 'other')
      ? analysis.kind
      : null;
  const name =
    analysis.name &&
    analysis.name !== document.name &&
    document.name === defaultDocumentName(document.originalFilename)
      ? analysis.name
      : null;
  const issuedAt = !document.issuedAt && analysis.issuedAt ? analysis.issuedAt : null;
  const expiresAt =
    !document.expiresAt && analysis.expiresAt && EXPIRING_KINDS.includes(kind ?? document.kind)
      ? analysis.expiresAt
      : null;
  // La fecha sola solo merece una propuesta en los documentos de los que vale la versión más
  // reciente (la vida laboral actualizada…); en el resto se propone junto con el tipo o el nombre.
  // La caducidad sí: es lo que más se revisa de un documento de identidad.
  if (!kind && !name && !expiresAt && !(issuedAt && SINGLE_VERSION_KINDS.includes(document.kind))) {
    return null;
  }
  return { kind, name, issuedAt, expiresAt };
}

export interface VersionedDocument {
  id: string;
  kind: DocumentKind;
  /** Tipo que deduce el análisis de su contenido, si deduce alguno. */
  contentKind?: DocumentKind | null;
  issuedAt: string | null;
  /** ISO. */
  createdAt: string;
  fingerprint: string | null;
}

/** Subidas separadas por menos de esto sin fecha de expedición son partes (anverso y reverso…). */
const SEPARATE_UPLOADS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Dos documentos del mismo tipo de versión única son versiones distintas si tienen fechas de
 * expedición distintas o, sin ellas, se subieron en momentos alejados: el anverso y el reverso del DNI
 * o varias páginas del libro de familia subidas a la vez son partes del mismo documento.
 */
function separateVersions(a: VersionedDocument, b: VersionedDocument): boolean {
  if (a.issuedAt && b.issuedAt) return a.issuedAt !== b.issuedAt;
  return Math.abs(Date.parse(a.createdAt) - Date.parse(b.createdAt)) > SEPARATE_UPLOADS_MS;
}

/** Ordena dos versiones: por la fecha de expedición si las dos la tienen; si no, por la de subida. */
function compareVersions(a: VersionedDocument, b: VersionedDocument): number {
  const byIssue = a.issuedAt && b.issuedAt ? a.issuedAt.localeCompare(b.issuedAt) : 0;
  return byIssue || a.createdAt.localeCompare(b.createdAt);
}

/**
 * La misma huella de contenido solo indica otra versión si alguno de los dos es de un tipo de versión
 * única, por su tipo o por su contenido (otra descarga de la vida laboral, aunque se subiera como
 * «Otro»): dos certificados de méritos que solo se diferencian en las horas o el curso son documentos
 * distintos.
 */
function sameContent(a: VersionedDocument, b: VersionedDocument): boolean {
  return (
    a.fingerprint !== null &&
    a.fingerprint === b.fingerprint &&
    [a.kind, b.kind, a.contentKind, b.contentKind].some(
      (kind) => kind != null && SINGLE_VERSION_KINDS.includes(kind),
    )
  );
}

/**
 * Para cada documento sustituido por otro más reciente, el id del más reciente de los que lo
 * sustituyen: los del mismo tipo de versión única (`SINGLE_VERSION_KINDS`) o con la misma huella de
 * contenido (`sameContent`). Se ordenan con `compareVersions`.
 */
export function newerVersions(documents: readonly VersionedDocument[]): Map<string, string> {
  const result = new Map<string, string>();
  for (const document of documents) {
    let newest: VersionedDocument | null = null;
    for (const other of documents) {
      if (other.id === document.id) continue;
      const related =
        (other.kind === document.kind &&
          SINGLE_VERSION_KINDS.includes(document.kind) &&
          separateVersions(other, document)) ||
        sameContent(other, document);
      if (!related || compareVersions(other, document) <= 0) continue;
      if (!newest || compareVersions(other, newest) > 0) newest = other;
    }
    if (newest) result.set(document.id, newest.id);
  }
  return result;
}
