/**
 * Códigos del CVN-XML que se importan. Fuentes:
 * - FECYT, paquete oficial `CvnXML_v1.4.3_2.1_17012025`: `SpecificationManual.xml` (nombre y tabla
 *   de cada dato), `CVNTreeModel.xml` (dónde va cada código en el XML), `ReferenceTables.xml`
 *   (valores de las tablas) y `Subtype_Spa.xml` (valores de `SubType1`/`SubType2`). Copia pública:
 *   github.com/holt00/TFG-open-cvn-schema/tree/main/docs/CvnXML_v1.4.3_2.1_17012025.
 * - FECYT, «Manual de Especificaciones Técnicas CVN» v1.4.3 (2025).
 * - CVN reales exportados por el editor de la FECYT (versiones 1.3.0 y 1.4.0) de las pruebas del
 *   portal del investigador de la Universidad de La Laguna (github.com/tic-ull/portal-del-investigador-cvn).
 */

/** Apartados (`CvnItemID/CVNPK`). */
export const ITEM = {
  currentPosition: '010.010.000.000',
  previousPosition: '010.020.000.000',
  degree: '020.010.010.000',
  doctorate: '020.010.020.000',
  postgraduate: '020.010.030.000',
  language: '020.060.000.000',
  teaching: '030.010.000.000',
  supervision: '030.040.000.000',
  project: '050.020.010.000',
  contract: '050.020.020.000',
  patent: '050.030.010.000',
  publication: '060.010.010.000',
  congress: '060.010.020.000',
  stay: '060.010.050.000',
  grant: '060.030.010.000',
} as const;

/** Datos personales del titular (`Agent`). */
export const AGENT = {
  givenName: '000.010.000.020',
  familyName: '000.010.000.010',
} as const;

/** Publicaciones, documentos científicos y técnicos (060.010.010.000). */
export const PUBLICATION = {
  /** Tipo de producción (`SubType1`): véase `PRODUCTION`. */
  type: '060.010.010.010',
  title: '060.010.010.030',
  authors: '060.010.010.040',
  /** Nombre de la revista o del libro, en el `Link` 080. */
  source: '060.010.010.210',
  volume: '060.010.010.080',
  pages: '060.010.010.090',
  publisher: '060.010.010.100',
  country: '060.010.010.110',
  city: '060.010.010.220',
  date: '060.010.010.140',
  url: '060.010.010.150',
  /** ISSN (tipo 010) e ISBN (tipo 020). */
  issnIsbn: '060.010.010.160',
  /** DOI y otros identificadores: tipo en `.410` y valor en `.400`. */
  idType: '060.010.010.410',
  idValue: '060.010.010.400',
  /** Indicios de calidad, en cada `Link` 070. */
  quality: {
    link: '070',
    category: '060.010.010.240',
    position: '060.010.010.250',
    journals: '060.010.010.260',
    impactFactor: '060.010.010.180',
    /** Fuente de impacto (tabla `CVN_AGENCY_B`): véase `IMPACT_SOURCE`. */
    source: '060.010.010.190',
    sourceOther: '060.010.010.200',
    /** Revista dentro del 25 % superior (booleano 1/0). */
    top25: '060.010.010.330',
  },
} as const;

/** Valores de `SubType1` del tipo de producción (`Subtype_Spa.xml`: 020→035, 004→148, 032→112). */
export const PRODUCTION = { article: '035', chapter: '148', book: '112' } as const;

/** Tabla `CVN_SOURCE_B` (tipo de `ExternalPK`). */
export const EXTERNAL_ID = { issn: '010', isbn: '020', doi: '040' } as const;

/** Tabla `CVN_AGENCY_B`. */
export const IMPACT_SOURCE = { jcr: '000', sjr: '010', inRecs: '020' } as const;

/** Trabajos presentados en congresos (060.010.020.000). */
export const CONGRESS = {
  title: '060.010.020.030',
  authors: '060.010.020.040',
  /** Tipo de participación (tabla `CVN_PARTICIPATION_E`). */
  participation: '060.010.020.050',
  /** Datos del congreso, en el `Link` 110. */
  name: '060.010.020.100',
  date: '060.010.020.190',
  city: '060.010.020.180',
  country: '060.010.020.150',
  /** Ciudad y país de la entidad organizadora, si no se indica dónde se celebró. */
  organizerCity: '060.010.020.360',
  organizerCountry: '060.010.020.340',
  /** Ámbito del congreso (tabla `CVN_SCOPE_A`). */
  scope: '060.010.020.080',
} as const;

/** Tabla `CVN_PARTICIPATION_E`: 970 póster; 050, 060, 070, 980 y 990, comités y organización. */
export const PARTICIPATION = {
  poster: '970',
  organization: ['050', '060', '070', '980', '990'],
} as const;

/** Tabla `CVN_SCOPE_A`. */
export const SCOPE = {
  regional: '000',
  national: '010',
  europeanUnion: '020',
  international: '030',
} as const;

/** Código ISO 3166 numérico de España. */
export const SPAIN = 724;

/** Proyectos de I+D+i financiados en convocatorias competitivas (050.020.010.000). */
export const PROJECT = {
  title: '050.020.010.010',
  scope: '050.020.010.040',
  /** Tipo de participación (tabla `CVN_PARTICIPATION_A`, 050 = investigador principal). */
  participation: '050.020.010.230',
  principalInvestigators: '050.020.010.140',
  researchers: '050.020.010.150',
  funder: '050.020.010.190',
  code: '050.020.010.260',
  start: '050.020.010.270',
  end: '050.020.010.410',
  duration: '050.020.010.280',
} as const;

/** Contratos, convenios o proyectos de I+D+i no competitivos (050.020.020.000). */
export const CONTRACT = {
  title: '050.020.020.010',
  scope: '050.020.020.040',
  principalInvestigators: '050.020.020.250',
  researchers: '050.020.020.260',
  funder: '050.020.020.120',
  code: '050.020.020.110',
  start: '050.020.020.180',
  duration: '050.020.020.190',
} as const;

export const PRINCIPAL_INVESTIGATOR = '050';

/** Propiedad industrial e intelectual (050.030.010.000). */
export const PATENT = {
  /** Tipo (`SubType2`): 026 patente de invención, 235 modelo de utilidad. */
  type: '050.030.010.030',
  title: '050.030.010.020',
  inventors: '050.030.010.090',
  applicationNumber: '050.030.010.110',
  date: '050.030.010.150',
  holder: '050.030.010.300',
  licensees: '050.030.010.250',
} as const;

export const PATENT_TYPES: readonly string[] = ['026', '235'];

/** Titulación universitaria (020.010.010.000). */
export const DEGREE = {
  /** Tabla `CVN_TITLE_A`: 940 doctor, 950 titulado superior, 960 titulado medio. */
  level: '020.010.010.010',
  title: '020.010.010.030',
  university: '020.010.010.090',
  date: '020.010.010.130',
  averageGrade: '020.010.010.140',
} as const;

export const DEGREE_LEVEL = { doctor: '940', higher: '950', intermediate: '960' } as const;

/** Doctorados (020.010.020.000). */
export const DOCTORATE = {
  program: '020.010.020.010',
  university: '020.010.020.100',
  date: '020.010.020.140',
  thesisTitle: '020.010.020.160',
  director: '020.010.020.170',
  coDirector: '020.010.020.180',
  grade: '020.010.020.190',
  international: '020.010.020.200',
  extraordinaryAward: '020.010.020.220',
  awardDate: '020.010.020.230',
} as const;

/** Otra formación universitaria de posgrado (020.010.030.000). */
export const POSTGRADUATE = {
  /** Tipo de formación (`SubType1`; `Subtype_Spa.xml`: máster 034→134). */
  type: '020.010.030.010',
  title: '020.010.030.020',
  university: '020.010.030.080',
  date: '020.010.030.120',
} as const;

export const MASTER = '134';

/** Conocimiento de idiomas (020.060.000.000). */
export const LANGUAGE = {
  /** Idioma (tabla ISO 639). */
  language: '020.060.000.010',
  /** Comprensión auditiva y de lectura, interacción y expresión oral, expresión escrita (A1…C2). */
  skills: [
    '020.060.000.120',
    '020.060.000.130',
    '020.060.000.140',
    '020.060.000.150',
    '020.060.000.160',
  ],
} as const;

/** Dirección de tesis doctorales y proyectos fin de carrera (030.040.000.000). */
export const SUPERVISION = {
  /** Tipo de proyecto (`SubType1`; `Subtype_Spa.xml`: tesis doctoral 067→100). */
  type: '030.040.000.010',
  title: '030.040.000.030',
  student: '030.040.000.120',
  date: '030.040.000.140',
  grade: '030.040.000.150',
  international: '030.040.000.190',
} as const;

export const DOCTORAL_THESIS: readonly string[] = ['100', '067'];

/** Estancias en centros públicos o privados (060.010.050.000). */
export const STAY = {
  center: '060.010.050.010',
  country: '060.010.050.050',
  city: '060.010.050.080',
  start: '060.010.050.090',
  duration: '060.010.050.100',
  end: '060.010.050.290',
} as const;

/** Ayudas y becas obtenidas (060.030.010.000). */
export const GRANT = {
  name: '060.030.010.010',
  /** Finalidad (tabla `CVN_SUMMONS_A`): 710 predoctoral, 670 posdoctoral. */
  purpose: '060.030.010.060',
  organization: '060.030.010.080',
  start: '060.030.010.130',
  duration: '060.030.010.140',
  end: '060.030.010.160',
} as const;

export const GRANT_PURPOSE = { predoctoral: '710', postdoctoral: '670' } as const;

/** Situación profesional actual (010.010) y cargos anteriores (010.020). */
export const POSITION = {
  employer: { current: '010.010.000.020', previous: '010.020.000.020' },
  title: { current: '010.010.000.170', previous: '010.020.000.170' },
  start: { current: '010.010.000.180', previous: '010.020.000.180' },
  /** Modalidad de contrato (tabla `CVN_SITUATION_A`, 040 = becario/a). */
  contract: { current: '010.010.000.190', previous: '010.020.000.200' },
  duration: { previous: '010.020.000.190' },
  end: { previous: '010.020.000.310' },
} as const;

export const FELLOW = '040';

/** Bloques del CVN, para explicar lo que no se importa. */
export const BLOCKS: Readonly<Record<string, string>> = {
  '010': 'Situación profesional',
  '020': 'Formación académica',
  '030': 'Actividad docente',
  '050': 'Experiencia científica y tecnológica',
  '060': 'Actividades científicas y tecnológicas',
  '070': 'Resumen de otros méritos',
};
