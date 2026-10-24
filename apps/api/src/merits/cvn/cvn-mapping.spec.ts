import { type MeritProposal, type MeritType, proposeMerit } from '@docunex/shared';
import { describe, expect, it } from 'vitest';
import { cvn } from '../../../test/support/cvn.js';
import { cvnFixture, cvnFixtureItems } from '../../../test/support/cvn-fixture.js';
import { endFromDuration, mapCvnItems } from './cvn-mapping.js';
import { durationToMonths, isoDate, parseCvnXml } from './cvn-xml.js';

const today = new Date('2026-10-24T10:00:00Z');

function proposals(xml = cvnFixture): MeritProposal[] {
  return mapCvnItems(parseCvnXml(xml), today).candidates.map((candidate, index) => ({
    ...proposeMerit(candidate, String(index)),
    duplicateOf: null,
  }));
}

function only(items: string[], type?: MeritType): MeritProposal {
  const found = proposals(cvn.document({ given: 'Lucía' }, ...items)).filter(
    (proposal) => type === undefined || proposal.type === type,
  );
  expect(found).toHaveLength(1);
  return found[0]!;
}

describe('mapCvnItems', () => {
  it('propone un mérito por cada apartado que encaja y explica lo que no', () => {
    const mapped = mapCvnItems(parseCvnXml(cvnFixture), today);
    expect(mapped.candidates.map((candidate) => candidate.type)).toEqual([
      'grant',
      'professional_activity',
      'academic_record',
      'other_degree',
      'master',
      'doctorate',
      'language',
      'project',
      'article',
      'article',
      'book',
      'book_chapter',
      'conference_talk',
      'poster',
      'research_stay',
    ]);
    expect(mapped.skipped).toEqual([
      { reason: 'Docencia impartida (el CV de la plaza no tiene apartado para ella)', count: 1 },
      { reason: 'Dirección de TFG, TFM y otros trabajos (no son tesis doctorales)', count: 1 },
      { reason: 'Otras publicaciones (informes, divulgación, reseñas…)', count: 1 },
      { reason: 'Organización de congresos y participación en comités', count: 1 },
      { reason: 'Otras ayudas y becas (viajes, premios, matrícula…)', count: 1 },
    ]);
  });

  it('artículo: revista, páginas, DOI y cuartil calculado con la posición en la categoría', () => {
    const article = only([cvnFixtureItems.article]);
    expect(article).toMatchObject({
      type: 'article',
      cvSection: '4.c.3.a',
      missing: [],
      title: 'Drought tolerance traits in Quercus ilex seedlings',
      year: 2024,
      data: {
        authors: 'Fernández-Gil, L.; Sánchez-Prieto, M.',
        journal: 'Tree Physiology',
        volume: '44',
        firstPage: '233',
        lastPage: '247',
        doi: '10.1093/treephys/tpad001',
        indexed: true,
        index: 'JCR',
        quartile: 'Q1',
        category: 'Forestry',
        rank: 12,
        categoryTotal: 150,
      },
    });
  });

  it('artículo sin indicios de calidad: pregunta si la revista está indexada', () => {
    const article = only([cvnFixtureItems.articleWithoutIndex]);
    expect(article.missing).toEqual([
      { field: 'indexed', label: 'Revista con índice de referencia' },
    ]);
    expect(article.cvSection).toBe('4.c.3');
  });

  it('artículo con el DOI solo en la URL, como en los CVN antiguos', () => {
    const article = only([
      cvn.item(
        '060.010.010.000',
        cvn.subtype('060.010.010.010', '035'),
        cvn.title('060.010.010.030', 'Título'),
        '<Url><Value code="060.010.010.150"><Item>http://dx.doi.org/10.1016/j.compedu.2011.08.014</Item></Value></Url>',
      ),
    ]);
    expect(article.data.doi).toBe('10.1016/j.compedu.2011.08.014');
  });

  it('libro y capítulo con su ISBN', () => {
    expect(only([cvnFixtureItems.book])).toMatchObject({
      type: 'book',
      missing: [],
      data: {
        publisher: 'Servicio de Publicaciones de la UEx',
        cityCountry: 'Cáceres/España',
        year: 2022,
        isbn: '978-84-9127-000-7',
      },
    });
    expect(only([cvnFixtureItems.chapter])).toMatchObject({
      type: 'book_chapter',
      missing: [],
      data: { bookTitle: 'Ecología del bosque mediterráneo', firstPage: '45', lastPage: '68' },
    });
  });

  it('congresos: ponencia o póster según la participación, y su carácter', () => {
    expect(only([cvnFixtureItems.talk])).toMatchObject({
      type: 'conference_talk',
      missing: [],
      data: {
        congress: 'Congreso Ibérico de Ecología',
        scope: 'national',
        city: 'Badajoz',
        country: 'España',
        year: 2023,
      },
    });
    expect(only([cvnFixtureItems.poster])).toMatchObject({
      type: 'poster',
      missing: [],
      data: { scope: 'international', country: 'Portugal', year: 2024 },
    });
  });

  it('proyecto: entidad financiadora, fin calculado con la duración e investigador principal', () => {
    expect(only([cvnFixtureItems.project])).toMatchObject({
      type: 'project',
      cvSection: '4.f.2',
      missing: [],
      data: {
        funder: 'Agencia Estatal de Investigación',
        code: 'PID2021-123456OB-I00',
        startDate: '2022-09-01',
        endDate: '2025-08-31',
        researchers: 6,
        principalInvestigator: 'Marta Sánchez Prieto',
      },
    });
  });

  it('si el titular es el investigador principal y no se nombra, usa su nombre', () => {
    const project = only([
      cvn.item(
        '050.020.010.000',
        cvn.title('050.020.010.010', 'Proyecto propio'),
        cvn.filter('050.020.010.230', '050'),
      ),
    ]);
    expect(project.data.principalInvestigator).toBe('Lucía');
    expect(project.missing.map((field) => field.field)).toEqual(['scope', 'funder', 'startDate']);
  });

  it('formación: expediente de la primera titulación, otra titulación, máster y doctorado', () => {
    const all = proposals();
    expect(all.find((p) => p.type === 'academic_record')).toMatchObject({
      title: 'Graduada en Biología',
      missing: [],
      data: { degree: 'Graduada en Biología', averageGrade: 8.41 },
    });
    expect(all.find((p) => p.type === 'other_degree')?.missing).toEqual([
      { field: 'averageGrade', label: 'Calificación media' },
    ]);
    expect(all.find((p) => p.type === 'master')?.missing).toEqual([
      { field: 'credits', label: 'Créditos' },
    ]);
    expect(all.find((p) => p.type === 'doctorate')).toMatchObject({
      missing: [],
      data: {
        thesisTitle: 'Tolerancia al estrés hídrico en encinas de la dehesa',
        supervisors: 'Marta Sánchez Prieto',
        defenseDate: '2025-05-20',
        grade: 'Sobresaliente cum laude',
        extraordinaryAward: false,
        international: true,
      },
    });
  });

  it('idioma: el nivel más bajo de las destrezas; falta la entidad certificadora', () => {
    expect(only([cvnFixtureItems.language])).toMatchObject({
      data: { language: 'Inglés', level: 'B2', certifier: null },
      missing: [{ field: 'certifier', label: 'Entidad certificadora' }],
    });
  });

  it('puestos: el de becario como beca de investigación (meses hasta hoy) y el resto como actividad', () => {
    expect(only([cvnFixtureItems.currentPosition])).toMatchObject({
      type: 'grant',
      cvSection: '4.a.1',
      missing: [],
      data: {
        kind: 'fpu_fpi',
        name: 'Investigadora predoctoral FPU',
        organization: 'Universidad de Extremadura',
        startDate: '2021-10-01',
        endDate: null,
        months: 60.8,
      },
    });
    expect(only([cvnFixtureItems.previousPosition])).toMatchObject({
      type: 'professional_activity',
      missing: [],
      data: {
        activity: 'Desarrolladora de software (Soluciones Digitales del Guadiana, S.L.)',
        months: 24,
      },
    });
  });

  it('estancia: centro, lugar, año y duración', () => {
    expect(only([cvnFixtureItems.stay])).toMatchObject({
      type: 'research_stay',
      missing: [],
      data: {
        center: 'Wageningen University & Research',
        city: 'Wageningen',
        country: 'Holanda',
        year: 2023,
        months: 3,
      },
    });
  });

  it('dirección de tesis doctoral', () => {
    const thesis = only([
      cvn.item(
        '030.040.000.000',
        cvn.subtype('030.040.000.010', '100'),
        cvn.title('030.040.000.030', 'Ecofisiología del alcornoque'),
        cvn.author('030.040.000.120', { given: 'Pablo', first: 'Ruiz', role: '010' }),
        cvn.date('030.040.000.140', '2026-02-20'),
        cvn.quality('030.040.000.150', 'Sobresaliente cum laude', '030'),
      ),
    ]);
    expect(thesis).toMatchObject({
      type: 'thesis_supervision',
      missing: [],
      data: {
        workTitle: 'Ecofisiología del alcornoque',
        thesis: 'Defendida, Sobresaliente cum laude',
        defenseDate: '2026-02-20',
        doctoralStudent: 'Pablo Ruiz',
      },
    });
  });

  it('patentes: solo las de invención y los modelos de utilidad', () => {
    const patent = (kind: string) =>
      cvn.item(
        '050.030.010.000',
        cvn.subtype('050.030.010.030', '058', kind),
        cvn.title('050.030.010.020', `Patente ${kind}`),
      );
    const mapped = mapCvnItems(
      parseCvnXml(cvn.document({}, patent('026'), patent('235'), patent('020'))),
      today,
    );
    expect(mapped.candidates.map((candidate) => candidate.title)).toEqual([
      'Patente 026',
      'Patente 235',
    ]);
    expect(mapped.skipped).toEqual([
      { reason: 'Marcas, diseños y otra propiedad industrial o intelectual', count: 1 },
    ]);
  });
});

describe('fechas y duraciones del CVN', () => {
  it('normaliza fechas completas e incompletas', () => {
    expect(isoDate('2014-04-01')).toBe('2014-04-01');
    expect(isoDate('2014-04-01T00:00:00.000+02:00')).toBe('2014-04-01');
    expect(isoDate('2012')).toBe('2012-01-01');
    expect(isoDate('2012-05')).toBe('2012-05-01');
    expect(isoDate('OTHERS')).toBeNull();
  });

  it('pasa las duraciones ISO 8601 a meses y calcula el fin', () => {
    expect(durationToMonths('P1Y1M1D')).toBe(13);
    expect(durationToMonths('P2M15D')).toBe(2.5);
    expect(durationToMonths('P')).toBeNull();
    expect(endFromDuration('2014-04-01', 'P3Y')).toBe('2017-03-31');
    expect(endFromDuration('2012-06-22', 'P3M14D')).toBe('2012-10-05');
    expect(endFromDuration(null, 'P3Y')).toBeNull();
  });
});
