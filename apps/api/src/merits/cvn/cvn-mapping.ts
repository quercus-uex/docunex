import { type MeritCandidate, monthsBetween } from '@docunex/shared';
import {
  BLOCKS,
  CONGRESS,
  CONTRACT,
  DEGREE,
  DEGREE_LEVEL,
  DOCTORAL_THESIS,
  DOCTORATE,
  EXTERNAL_ID,
  FELLOW,
  GRANT,
  GRANT_PURPOSE,
  IMPACT_SOURCE,
  ITEM,
  LANGUAGE,
  MASTER,
  PARTICIPATION,
  PATENT,
  PATENT_TYPES,
  POSITION,
  POSTGRADUATE,
  PRINCIPAL_INVESTIGATOR,
  PRODUCTION,
  PROJECT,
  PUBLICATION,
  SCOPE,
  SPAIN,
  STAY,
  SUPERVISION,
  AGENT,
} from './cvn-codes.js';
import { CVN_COUNTRIES } from './cvn-countries.js';
import type { CvnAuthor, CvnItem, CvnNode, ParsedCvn } from './cvn-xml.js';

export interface CvnMapping {
  candidates: MeritCandidate[];
  skipped: { reason: string; count: number }[];
}

/** Lo que se hace con un apartado: proponer un mérito, explicar por qué no, o callar. */
type Outcome = MeritCandidate | { skip: string } | null;

interface Context {
  /** Nombre del titular del CVN, para los proyectos en los que es el investigador principal. */
  holder: string | null;
  /** Hoy (ISO), para los meses del puesto actual. */
  today: string;
  /** Titulación que se propone como expediente académico (la primera de grado o licenciatura). */
  mainDegree: CvnItem | null;
}

/** Méritos que se proponen a partir de los apartados del CVN. */
export function mapCvnItems(cvn: ParsedCvn, today = new Date()): CvnMapping {
  const context: Context = {
    holder: cvn.agent ? holderName(cvn.agent) : null,
    today: today.toISOString().slice(0, 10),
    mainDegree: mainDegree(cvn.items),
  };
  const candidates: MeritCandidate[] = [];
  const skipped = new Map<string, number>();
  for (const item of cvn.items) {
    const outcome = mapItem(item, context);
    if (outcome === null) continue;
    if ('skip' in outcome) skipped.set(outcome.skip, (skipped.get(outcome.skip) ?? 0) + 1);
    else candidates.push(outcome);
  }
  return {
    candidates,
    skipped: [...skipped].map(([reason, count]) => ({ reason, count })),
  };
}

function mapItem(item: CvnItem, context: Context): Outcome {
  switch (item.code) {
    case ITEM.publication:
      return publication(item);
    case ITEM.congress:
      return congress(item);
    case ITEM.project:
      return fundedWork(item, 'project', PROJECT, context);
    case ITEM.contract:
      return fundedWork(item, 'industry_contract', CONTRACT, context);
    case ITEM.patent:
      return patent(item);
    case ITEM.degree:
      return degree(item, context);
    case ITEM.doctorate:
      return doctorate(item);
    case ITEM.postgraduate:
      return postgraduate(item);
    case ITEM.language:
      return language(item);
    case ITEM.supervision:
      return supervision(item);
    case ITEM.stay:
      return stay(item);
    case ITEM.grant:
      return grant(item);
    case ITEM.currentPosition:
      return position(item, 'current', context);
    case ITEM.previousPosition:
      return position(item, 'previous', context);
    case ITEM.teaching:
      return { skip: 'Docencia impartida (el CV de la plaza no tiene apartado para ella)' };
    default:
      return otherSection(item.code);
  }
}

function otherSection(code: string): Outcome {
  const block = BLOCKS[code.slice(0, 3)];
  // Los datos personales y los bloques sin méritos no se mencionan.
  return block ? { skip: `Otros apartados de «${block}»` } : null;
}

// --- Publicaciones ----------------------------------------------------------------------------

function publication(item: CvnItem): Outcome {
  const type = item.text(PUBLICATION.type, 'SubType1');
  const title = item.text(PUBLICATION.title, 'Name');
  if (!title) return { skip: 'Publicaciones sin título' };
  const authors = authorList(item.authors(PUBLICATION.authors));
  const year = yearOf(item.date(PUBLICATION.date));
  const source = item.text(PUBLICATION.source, 'Name');
  const ids = item.externalIds(PUBLICATION.issnIsbn);
  const isbn = ids.find((id) => id.type === EXTERNAL_ID.isbn)?.value ?? null;
  const publisher = item.text(PUBLICATION.publisher, 'EntityName');
  const cityCountry = join(
    '/',
    item.text(PUBLICATION.city, 'City'),
    countryName(item, PUBLICATION.country),
  );
  const firstPage = item.text(PUBLICATION.pages, 'InitialPage');
  const lastPage = item.text(PUBLICATION.pages, 'FinalPage');

  switch (type) {
    case PRODUCTION.article: {
      const doi = findDoi(item);
      const quality = journalQuality(item);
      return {
        type: 'article',
        title,
        data: {
          title,
          authors,
          journal: source,
          volume: item.text(PUBLICATION.volume, 'Volume'),
          firstPage,
          lastPage,
          year,
          doi,
          ...quality.data,
        },
        unknown: quality.unknown,
        details: lines(
          ['Autores', authors],
          ['Revista', source],
          ['DOI', doi],
          ['Índice', quality.summary],
        ),
      };
    }
    case PRODUCTION.book:
      return {
        type: 'book',
        title,
        data: { title, authors, publisher, cityCountry, year, isbn },
        details: lines(['Autores', authors], ['Editorial', publisher], ['ISBN', isbn]),
      };
    case PRODUCTION.chapter:
      return {
        type: 'book_chapter',
        title,
        data: {
          chapterTitle: title,
          authors,
          firstPage,
          lastPage,
          bookTitle: source,
          publisher,
          cityCountry,
          year,
          isbn,
        },
        details: lines(['Autores', authors], ['Libro', source], ['ISBN', isbn]),
      };
    default:
      return { skip: 'Otras publicaciones (informes, divulgación, reseñas…)' };
  }
}

/** DOI de los identificadores o, en los CVN antiguos, de la URL (`https://doi.org/10…`). */
function findDoi(item: CvnItem): string | null {
  const id = item
    .externalIds(PUBLICATION.idType, PUBLICATION.idValue)
    .find((pk) => pk.type === EXTERNAL_ID.doi);
  const candidates = [id?.value, item.text(PUBLICATION.url, 'Value')];
  for (const value of candidates) {
    const doi = value && /\b(10\.\d{4,9}\/\S+)/.exec(value)?.[1];
    if (doi) return doi.replace(/[.,;]$/, '');
  }
  return null;
}

interface QualityInfo {
  index: 'JCR' | 'SJR' | 'other';
  otherIndex: string | null;
  category: string | null;
  rank: number | null;
  total: number | null;
  top25: boolean;
}

/**
 * Índice, cuartil y posición de la revista según los indicios de calidad del CVN. El CVN no tiene
 * cuartil: se calcula con la posición y el total de revistas de la categoría (o, si solo dice que
 * está en el 25 % superior, Q1). Sin indicios no se sabe si está indexada y se pregunta.
 */
function journalQuality(item: CvnItem): {
  data: Record<string, unknown>;
  unknown: string[];
  summary: string | null;
} {
  const all = item
    .links(PUBLICATION.quality.link)
    .map(qualityOf)
    .filter((q) => q !== null);
  const rank = (q: QualityInfo) =>
    (q.index === 'JCR' ? 0 : q.index === 'SJR' ? 2 : 4) + (q.rank && q.total ? 0 : 1);
  const best = all.sort((a, b) => rank(a) - rank(b))[0];
  if (!best) return { data: { indexed: false }, unknown: ['indexed'], summary: null };

  const quartile =
    best.rank && best.total && best.rank <= best.total
      ? (`Q${Math.min(4, Math.ceil((best.rank / best.total) * 4))}` as const)
      : best.top25
        ? 'Q1'
        : null;
  const indexName = best.index === 'other' ? (best.otherIndex ?? 'Otro') : best.index;
  return {
    data: {
      indexed: true,
      index: best.index,
      otherIndex: best.otherIndex,
      quartile,
      category: best.category,
      rank: best.rank,
      categoryTotal: best.total,
    },
    unknown: [],
    summary: join(
      ', ',
      indexName,
      quartile,
      best.rank && best.total ? `${best.rank} de ${best.total}` : null,
      best.category,
    ),
  };
}

function qualityOf(link: CvnNode): QualityInfo | null {
  const q = PUBLICATION.quality;
  const source = link.text(q.source, 'Agency');
  const otherIndex = link.text(q.sourceOther);
  const category = link.text(q.category, 'Name');
  const rank = toInteger(link.text(q.position, 'Measure'));
  const total = toInteger(link.text(q.journals, 'MaxValue'));
  const top25 = link.text(q.top25, 'Measure') === '1';
  if (!source && !category && rank === null && !top25) return null;
  return {
    index: source === IMPACT_SOURCE.jcr ? 'JCR' : source === IMPACT_SOURCE.sjr ? 'SJR' : 'other',
    otherIndex:
      source === IMPACT_SOURCE.jcr || source === IMPACT_SOURCE.sjr
        ? null
        : source === IMPACT_SOURCE.inRecs
          ? 'IN-RECS'
          : otherIndex,
    category: category === 'OTHERS' ? null : category,
    rank,
    total,
    top25,
  };
}

// --- Congresos ----------------------------------------------------------------------------------

function congress(item: CvnItem): Outcome {
  const participation = item.text(CONGRESS.participation, 'Value');
  if ((PARTICIPATION.organization as readonly string[]).includes(participation ?? '')) {
    return { skip: 'Organización de congresos y participación en comités' };
  }
  const title = item.text(CONGRESS.title, 'Name');
  if (!title) return { skip: 'Trabajos en congresos sin título' };
  const authors = authorList(item.authors(CONGRESS.authors));
  const name = item.text(CONGRESS.name, 'Name');
  const countryField = item.text(CONGRESS.country, 'CountryCode')
    ? CONGRESS.country
    : CONGRESS.organizerCountry;
  const countryCode = Number(item.text(countryField, 'CountryCode'));
  const scopeCode = item.text(CONGRESS.scope, 'Type');
  const scope =
    scopeCode === SCOPE.regional || scopeCode === SCOPE.national
      ? 'national'
      : scopeCode === SCOPE.europeanUnion || scopeCode === SCOPE.international
        ? 'international'
        : countryCode && countryCode !== SPAIN
          ? 'international'
          : null;
  return {
    type: participation === PARTICIPATION.poster ? 'poster' : 'conference_talk',
    title,
    data: {
      authors,
      title,
      congress: name,
      scope,
      city: item.text(CONGRESS.city, 'City') ?? item.text(CONGRESS.organizerCity, 'City'),
      country: countryName(item, countryField),
      year: yearOf(item.date(CONGRESS.date)),
    },
    details: lines(['Autores', authors], ['Congreso', name]),
  };
}

// --- Proyectos y contratos ----------------------------------------------------------------------

function fundedWork(
  item: CvnItem,
  type: 'project' | 'industry_contract',
  codes: typeof PROJECT | typeof CONTRACT,
  context: Context,
): Outcome {
  const title = item.text(codes.title, 'Name');
  if (!title) return { skip: 'Proyectos y contratos sin título' };
  const scopeCode = item.text(codes.scope, 'Type');
  const scope =
    scopeCode === SCOPE.regional
      ? 'regional'
      : scopeCode === SCOPE.national
        ? 'national'
        : scopeCode === SCOPE.europeanUnion || scopeCode === SCOPE.international
          ? 'international'
          : null;
  const funder = item.texts(codes.funder, 'EntityName').join('; ') || null;
  const startDate = item.date(codes.start);
  const endDate =
    ('end' in codes ? item.date(codes.end) : null) ??
    endFromDuration(startDate, item.text(codes.duration, 'Duration'));
  const investigators = item.authors(codes.principalInvestigators).map(personName);
  const isPrincipal =
    'participation' in codes && item.text(codes.participation, 'Value') === PRINCIPAL_INVESTIGATOR;
  const principalInvestigator =
    investigators.join('; ') || (isPrincipal ? context.holder : null) || null;
  const researchers = toInteger(item.text(codes.researchers, 'Value'));
  return {
    type,
    title,
    data: {
      title,
      scope,
      funder,
      code: item.externalIds(codes.code)[0]?.value ?? null,
      startDate,
      endDate,
      researchers: researchers && researchers > 0 ? researchers : null,
      principalInvestigator,
    },
    details: lines(
      ['Entidad financiadora', funder],
      ['Investigador principal', principalInvestigator],
      ['Periodo', join(' – ', startDate, endDate)],
    ),
  };
}

// --- Patentes -----------------------------------------------------------------------------------

function patent(item: CvnItem): Outcome {
  const kind = item.text(PATENT.type, 'SubType2');
  if (kind && !PATENT_TYPES.includes(kind)) {
    return { skip: 'Marcas, diseños y otra propiedad industrial o intelectual' };
  }
  const title = item.text(PATENT.title, 'Name');
  if (!title) return { skip: 'Patentes sin título' };
  const inventors = authorList(item.authors(PATENT.inventors));
  const companies = item.texts(PATENT.licensees, 'EntityName').join('; ') || null;
  return {
    type: 'patent',
    title,
    data: {
      inventors,
      title,
      applicationNumber: item.externalIds(PATENT.applicationNumber)[0]?.value ?? null,
      date: item.date(PATENT.date),
      holder: item.texts(PATENT.holder, 'EntityName').join('; ') || null,
      companies,
    },
    details: lines(['Inventores', inventors], ['Explotada por', companies]),
  };
}

// --- Formación ----------------------------------------------------------------------------------

/** Primera titulación superior (o, si no hay, la primera de todas): la del expediente académico. */
function mainDegree(items: CvnItem[]): CvnItem | null {
  const degrees = items
    .filter((item) => item.code === ITEM.degree)
    .filter((item) => item.text(DEGREE.level, 'Value') !== DEGREE_LEVEL.doctor)
    .sort((a, b) => (a.date(DEGREE.date) ?? '9999').localeCompare(b.date(DEGREE.date) ?? '9999'));
  return (
    degrees.find((item) => item.text(DEGREE.level, 'Value') === DEGREE_LEVEL.higher) ??
    degrees[0] ??
    null
  );
}

function degree(item: CvnItem, context: Context): Outcome {
  if (item.text(DEGREE.level, 'Value') === DEGREE_LEVEL.doctor) {
    return { skip: 'Títulos de doctor (se importan desde «Doctorados»)' };
  }
  const title = item.text(DEGREE.title, 'Name');
  if (!title) return { skip: 'Titulaciones sin nombre' };
  const university = item.text(DEGREE.university, 'EntityName');
  const grade = toNumber(item.text(DEGREE.averageGrade, 'Measure'));
  return {
    type: item === context.mainDegree ? 'academic_record' : 'other_degree',
    title,
    year: yearOf(item.date(DEGREE.date)),
    data: { degree: title, averageGrade: grade !== null && grade <= 10 ? grade : null },
    details: lines(
      ['Universidad', university],
      ['Fecha', item.date(DEGREE.date)],
      [
        'Nota',
        item === context.mainDegree
          ? 'Se propone como la titulación con la que accedes a la plaza (nota media del expediente).'
          : null,
      ],
    ),
  };
}

function doctorate(item: CvnItem): Outcome {
  const program = item.text(DOCTORATE.program, 'Name');
  const thesisTitle = item.text(DOCTORATE.thesisTitle, 'Name');
  const supervisors = [
    ...item.authors(DOCTORATE.director),
    ...item.authors(DOCTORATE.coDirector),
  ].map(personName);
  const extraordinaryAward = item.text(DOCTORATE.extraordinaryAward, 'Measure') === '1';
  return {
    type: 'doctorate',
    title: thesisTitle ?? program ?? 'Doctorado',
    data: {
      thesisTitle,
      supervisors: supervisors.join('; ') || null,
      defenseDate: item.date(DOCTORATE.date),
      grade: item.text(DOCTORATE.grade, 'Measure'),
      extraordinaryAward,
      awardDate: extraordinaryAward ? item.date(DOCTORATE.awardDate) : null,
      international: item.text(DOCTORATE.international, 'Measure') === '1',
    },
    details: lines(
      ['Programa', program],
      ['Universidad', item.text(DOCTORATE.university, 'EntityName')],
    ),
  };
}

function postgraduate(item: CvnItem): Outcome {
  if (item.text(POSTGRADUATE.type, 'SubType1') !== MASTER) {
    return { skip: 'Otra formación de posgrado (especialidad, extensión universitaria…)' };
  }
  const name = item.text(POSTGRADUATE.title, 'Name');
  if (!name) return { skip: 'Másteres sin nombre' };
  return {
    type: 'master',
    title: name,
    year: yearOf(item.date(POSTGRADUATE.date)),
    data: { name },
    details: lines(
      ['Universidad', item.text(POSTGRADUATE.university, 'EntityName')],
      [
        'Nota',
        'Si es el máster que te dio acceso al doctorado, añádelo mejor como «Cursos de doctorado o máster habilitante».',
      ],
    ),
  };
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const languageNames = new Intl.DisplayNames(['es'], { type: 'language' });

/** Idioma con el nivel más bajo de las cinco destrezas (el que podría acreditar). */
function language(item: CvnItem): Outcome {
  const code =
    item.text(LANGUAGE.language, 'Identification') ?? item.text(LANGUAGE.language, 'Name');
  if (!code) return { skip: 'Idiomas sin indicar' };
  const name = languageName(code);
  const levels = LANGUAGE.skills
    .map((skill) => item.text(skill, 'Measure')?.toUpperCase())
    .filter((level): level is string => level !== undefined && LEVELS.includes(level));
  const level = levels.sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b))[0] ?? null;
  return {
    type: 'language',
    title: name,
    data: { language: name, level, certifier: null },
    details: lines(['Niveles en el CVN', levels.length ? [...new Set(levels)].join(', ') : null]),
  };
}

function languageName(code: string): string {
  if (/^[a-z]{2,3}$/i.test(code)) {
    try {
      const name = languageNames.of(code.toLowerCase());
      if (name && name.toLowerCase() !== code.toLowerCase()) {
        return name.charAt(0).toUpperCase() + name.slice(1);
      }
    } catch {
      // Código no reconocido: se deja tal cual.
    }
  }
  return code;
}

// --- Dirección de tesis -------------------------------------------------------------------------

function supervision(item: CvnItem): Outcome {
  if (!DOCTORAL_THESIS.includes(item.text(SUPERVISION.type, 'SubType1') ?? '')) {
    return { skip: 'Dirección de TFG, TFM y otros trabajos (no son tesis doctorales)' };
  }
  const workTitle = item.text(SUPERVISION.title, 'Name');
  if (!workTitle) return { skip: 'Tesis dirigidas sin título' };
  const defenseDate = item.date(SUPERVISION.date);
  const grade = item.text(SUPERVISION.grade, 'Measure');
  const international = item.text(SUPERVISION.international, 'Measure') === '1';
  return {
    type: 'thesis_supervision',
    title: workTitle,
    data: {
      workTitle,
      thesis: defenseDate
        ? join(', ', 'Defendida', grade, international ? 'Doctorado internacional' : null)
        : null,
      defenseDate,
      doctoralStudent: item.authors(SUPERVISION.student).map(personName).join('; ') || null,
    },
  };
}

// --- Estancias, becas y puestos -----------------------------------------------------------------

function stay(item: CvnItem): Outcome {
  const center = item.text(STAY.center, 'EntityName');
  if (!center) return { skip: 'Estancias sin centro' };
  const start = item.date(STAY.start);
  const months = item.durationMonths(STAY.duration) ?? monthsBetween(start, item.date(STAY.end));
  return {
    type: 'research_stay',
    title: center,
    data: {
      center,
      city: item.text(STAY.city, 'City'),
      country: countryName(item, STAY.country),
      year: yearOf(start),
      months,
    },
    details: lines(['Desde', start], ['Hasta', item.date(STAY.end)]),
  };
}

const RESEARCH_GRANT =
  /\b(fpu|fpi|predoc|posdoc|postdoc|juan de la cierva|ram[oó]n y cajal|marie|margarita salas|mar[ií]a zambrano|investigador|investigaci[oó]n|beca|contrato)/i;
const RESEARCH_POSITION =
  /\b(fpu|fpi|predoctoral|posdoctoral|postdoctoral|juan de la cierva|ram[oó]n y cajal|margarita salas|mar[ií]a zambrano|investigador[a]? (?:predoctoral|posdoctoral|postdoctoral|en formaci[oó]n))\b/i;
const FPU_FPI = /\b(fpu|fpi)\b/i;
const POSTDOC = /posdoc|postdoc|juan de la cierva|ram[oó]n y cajal|margarita salas|zambrano|marie/i;

function grant(item: CvnItem): Outcome {
  const name = item.text(GRANT.name, 'Name');
  if (!name) return { skip: 'Ayudas y becas sin nombre' };
  const purpose = item.text(GRANT.purpose, 'Value');
  const research =
    purpose === GRANT_PURPOSE.predoctoral ||
    purpose === GRANT_PURPOSE.postdoctoral ||
    RESEARCH_GRANT.test(name);
  if (!research) return { skip: 'Otras ayudas y becas (viajes, premios, matrícula…)' };
  const startDate = item.date(GRANT.start);
  const endDate =
    item.date(GRANT.end) ?? endFromDuration(startDate, item.text(GRANT.duration, 'Duration'));
  return researchContract({
    name,
    organization: item.text(GRANT.organization, 'EntityName'),
    startDate,
    endDate,
    postdoc: purpose === GRANT_PURPOSE.postdoctoral || POSTDOC.test(name),
    until: endDate,
  });
}

function researchContract(contract: {
  name: string;
  organization: string | null;
  startDate: string | null;
  endDate: string | null;
  postdoc: boolean;
  /** Hasta cuándo se cuentan los meses (hoy, si sigue en curso). */
  until: string | null;
}): MeritCandidate {
  const { name, organization, startDate, endDate } = contract;
  return {
    type: 'grant',
    title: name,
    data: {
      kind: contract.postdoc ? 'postdoc' : FPU_FPI.test(name) ? 'fpu_fpi' : 'other',
      name,
      organization,
      startDate,
      endDate,
      months: monthsBetween(startDate, contract.until),
    },
    details: lines(['Organismo', organization], ['Periodo', join(' – ', startDate, endDate)]),
  };
}

/**
 * Puestos: los de becario o con nombre de contrato de investigación (FPU, Juan de la Cierva…) se
 * proponen como beca o contrato de investigación; el resto, como actividad profesional.
 */
function position(item: CvnItem, when: 'current' | 'previous', context: Context): Outcome {
  const title = item.text(POSITION.title[when], 'Name');
  const employer = item.text(POSITION.employer[when], 'EntityName');
  if (!title && !employer) return { skip: 'Puestos sin cargo ni entidad' };
  const startDate = item.date(POSITION.start[when]);
  const endDate =
    when === 'previous'
      ? (item.date(POSITION.end.previous) ??
        endFromDuration(startDate, item.text(POSITION.duration.previous, 'Duration')))
      : null;
  const fellow = item.text(POSITION.contract[when], 'Value') === FELLOW;
  const name = title ?? employer!;
  if (fellow || RESEARCH_POSITION.test(name)) {
    return researchContract({
      name,
      organization: employer,
      startDate,
      endDate,
      postdoc: POSTDOC.test(name),
      until: endDate ?? context.today,
    });
  }
  const activity = title && employer ? `${title} (${employer})` : name;
  return {
    type: 'professional_activity',
    title: activity,
    data: {
      activity,
      startDate,
      endDate,
      months: monthsBetween(startDate, endDate ?? context.today),
    },
    details: lines(['Periodo', join(' – ', startDate, endDate ?? 'actualidad')]),
  };
}

// --- Utilidades ---------------------------------------------------------------------------------

function holderName(agent: CvnNode): string | null {
  return (
    join(
      ' ',
      agent.text(AGENT.givenName, 'GivenName'),
      agent.text(AGENT.familyName, 'FirstFamilyName'),
      agent.text(AGENT.familyName, 'SecondFamilyName'),
    ) || null
  );
}

/** "Nombre Apellidos" (o la firma, si no hay nombre). */
function personName(author: CvnAuthor): string {
  return (
    join(' ', author.givenName, author.firstFamilyName, author.secondFamilyName) ||
    author.signature ||
    ''
  );
}

/** Autores como se firman ("Ruiz, I.; Pérez, A."), separados por "; ". */
function authorList(authors: CvnAuthor[]): string | null {
  const names = authors
    .map(
      (author) =>
        author.signature ||
        join(', ', join(' ', author.firstFamilyName, author.secondFamilyName), author.givenName),
    )
    .filter((name) => name !== '');
  return names.length > 0 ? names.join('; ') : null;
}

function countryName(node: CvnNode, code: string): string | null {
  const value = node.text(code, 'CountryCode');
  if (!value) return null;
  return CVN_COUNTRIES[Number(value)] ?? null;
}

function yearOf(date: string | null): number | null {
  return date ? Number(date.slice(0, 4)) : null;
}

function toNumber(value: string | null): number | null {
  if (value === null) return null;
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

function toInteger(value: string | null): number | null {
  const number = toNumber(value);
  return number === null ? null : Math.round(number);
}

/** Fecha de fin a partir del inicio y la duración (`P3Y` desde el 1/4/2014 → 31/3/2017). */
export function endFromDuration(start: string | null, duration: string | null): string | null {
  if (!start || !duration) return null;
  const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?$/i.exec(duration.trim());
  if (!match || duration.trim().toUpperCase() === 'P') return null;
  const [, years = '0', months = '0', days = '0'] = match;
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + Number(years));
  date.setUTCMonth(date.getUTCMonth() + Number(months));
  date.setUTCDate(date.getUTCDate() + Number(days) - 1);
  return date.toISOString().slice(0, 10);
}

function join(separator: string, ...parts: (string | number | null | undefined)[]): string {
  return parts.filter((part) => part !== null && part !== undefined && part !== '').join(separator);
}

/** Líneas "Etiqueta: valor" de los detalles, sin las vacías. */
function lines(...entries: [string, string | number | null | undefined][]): string[] {
  return entries.flatMap(([label, value]) =>
    value === null || value === undefined || value === '' ? [] : [`${label}: ${value}`],
  );
}
