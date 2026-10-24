import { describe, expect, it } from 'vitest';
import {
  answerProposal,
  asksIndexed,
  bulkMeritsInputSchema,
  duplicateFinder,
  findDuplicate,
  isSameMerit,
  proposeMerit,
  similarity,
} from './import.js';
import { MERIT_EXAMPLES } from './examples.js';

describe('proposeMerit', () => {
  it('propone tal cual un mérito completo y lo sitúa en su apartado', () => {
    const proposal = proposeMerit(
      { type: 'article', data: { ...MERIT_EXAMPLES.article }, title: 'Energy-aware' },
      'p1',
    );
    expect(proposal).toMatchObject({
      key: 'p1',
      type: 'article',
      missing: [],
      cvSection: '4.c.3.a',
      year: 2024,
      title: 'Energy-aware',
    });
  });

  it('lista los campos obligatorios que faltan y agrupa en el apartado común', () => {
    const { indexed: _, quartile: __, ...data } = MERIT_EXAMPLES.article;
    const proposal = proposeMerit(
      { type: 'article', data: { ...data, journal: null }, unknown: ['indexed'], title: 'X' },
      'p2',
    );
    expect(proposal.missing).toEqual([
      { field: 'journal', label: 'Revista o publicación periódica' },
      { field: 'indexed', label: 'Revista con índice de referencia' },
    ]);
    expect(proposal.cvSection).toBe('4.c.3');
    expect(proposal.year).toBe(2024);
  });

  it('descarta los valores no válidos: si el campo es opcional, la propuesta sigue completa', () => {
    const proposal = proposeMerit(
      { type: 'article', data: { ...MERIT_EXAMPLES.article, doi: 'no es un doi' }, title: 'X' },
      'p3',
    );
    expect(proposal.missing).toEqual([]);
    expect(proposal.data.doi).toBeNull();
  });

  it('pide de nuevo un valor obligatorio no válido', () => {
    const proposal = proposeMerit(
      { type: 'book', data: { ...MERIT_EXAMPLES.book, isbn: '123' }, title: 'Libro' },
      'p4',
    );
    expect(proposal.missing).toEqual([{ field: 'isbn', label: 'ISBN' }]);
    expect(proposal.data.isbn).toBeNull();
    expect(proposal.cvSection).toBe('4.c.1');
  });

  it('solo devuelve los campos del tipo', () => {
    const proposal = proposeMerit(
      { type: 'research_stay', data: { center: 'MIT', ajeno: 1 }, title: 'MIT' },
      'p5',
    );
    expect(proposal.data).toEqual({ center: 'MIT' });
  });

  it('acepta los datos propuestos en el alta en bloque', () => {
    const proposal = proposeMerit(
      { type: 'project', data: { ...MERIT_EXAMPLES.project }, title: 'P' },
      'p6',
    );
    const result = bulkMeritsInputSchema.safeParse({
      merits: [{ type: proposal.type, data: proposal.data, notes: null, documentIds: [] }],
    });
    expect(result.success).toBe(true);
  });
});

describe('respuesta a lo que falta', () => {
  const {
    index: _,
    quartile: __,
    category: ___,
    rank: ____,
    categoryTotal: _____,
    ...base
  } = MERIT_EXAMPLES.article;
  /** Artículo del CVN sin indicios de calidad: no se sabe si la revista está indexada. */
  const withoutIndex = () => ({
    ...proposeMerit(
      {
        type: 'article',
        data: { ...base, indexed: false },
        unknown: ['indexed'],
        title: 'Energy-aware',
        details: ['Revista X'],
      },
      'p1',
    ),
    duplicateOf: null,
  });

  it('pregunta solo por los artículos a los que únicamente les falta saber si están indexados', () => {
    expect(asksIndexed(withoutIndex())).toBe(true);
    const alsoJournal = proposeMerit(
      { type: 'article', data: { ...base, journal: null }, unknown: ['indexed'], title: 'X' },
      'p2',
    );
    expect(asksIndexed(alsoJournal)).toBe(false);
    expect(asksIndexed({ type: 'book', missing: [{ field: 'indexed', label: '' }] })).toBe(false);
    expect(asksIndexed({ type: 'article', missing: [] })).toBe(false);
  });

  it('"No": queda completo, sin indexar y en 4.c.3.b', () => {
    const answered = answerProposal(withoutIndex(), 'indexed', false);
    expect(answered).toMatchObject({
      key: 'p1',
      missing: [],
      cvSection: '4.c.3.b',
      title: 'Energy-aware',
      year: 2024,
      details: ['Revista X'],
      duplicateOf: null,
      data: { indexed: false, index: null, quartile: null, journal: base.journal },
    });
  });

  it('"Sí": queda indexado y pide el índice y el cuartil', () => {
    const answered = answerProposal(withoutIndex(), 'indexed', true);
    expect(answered.data).toMatchObject({ indexed: true, title: base.title });
    expect(answered.missing).toEqual([
      { field: 'index', label: 'Índice' },
      { field: 'quartile', label: 'Cuartil' },
    ]);
    expect(answered.cvSection).toBe('4.c.3');
    expect(asksIndexed(answered)).toBe(false);
  });

  it('se puede cambiar de respuesta y conserva el duplicado', () => {
    const proposal = { ...withoutIndex(), duplicateOf: 'm1' };
    const back = answerProposal(answerProposal(proposal, 'indexed', true), 'indexed', false);
    expect(back).toMatchObject({ missing: [], cvSection: '4.c.3.b', duplicateOf: 'm1' });
  });

  it('sigue pidiendo los demás datos que faltaban', () => {
    const proposal = {
      ...proposeMerit(
        { type: 'article', data: { ...base, journal: null }, unknown: ['indexed'], title: 'X' },
        'p2',
      ),
      duplicateOf: null,
    };
    const answered = answerProposal(proposal, 'indexed', false);
    expect(answered.missing.map((m) => m.field)).toEqual(['journal']);
  });
});

describe('duplicados', () => {
  const article = { type: 'article' as const, data: { ...MERIT_EXAMPLES.article } };

  it('mide el parecido de los títulos sin tildes ni signos', () => {
    expect(similarity('Planificación energética', 'planificacion  energetica.')).toBe(1);
    expect(similarity('Energy-aware scheduling', 'Graph neural networks')).toBeLessThan(0.3);
  });

  it('reconoce el mismo artículo por el DOI, aunque cambie el título', () => {
    expect(
      isSameMerit(article, {
        type: 'article',
        data: {
          ...article.data,
          title: 'Otro',
          doi: 'https://doi.org/10.1016/J.FUTURE.2024.01.001',
        },
      }),
    ).toBe(true);
  });

  it('dos DOI distintos no son el mismo artículo aunque el título se parezca', () => {
    expect(
      isSameMerit(article, { type: 'article', data: { ...article.data, doi: '10.1/otro' } }),
    ).toBe(false);
  });

  it('sin DOI, compara el título y el año', () => {
    const other = { type: 'article' as const, data: { ...article.data, doi: null } };
    expect(
      isSameMerit(other, { ...other, data: { ...other.data, title: other.data.title + '.' } }),
    ).toBe(true);
    expect(isSameMerit(other, { ...other, data: { ...other.data, year: 2018 } })).toBe(false);
    expect(isSameMerit(other, { type: 'conference_talk', data: other.data })).toBe(false);
  });

  it('devuelve el primer mérito que coincide', () => {
    const merits = [
      { id: 'a', type: 'project' as const, data: { ...MERIT_EXAMPLES.project } },
      { id: 'b', ...article },
    ];
    expect(findDuplicate(article, merits)?.id).toBe('b');
    expect(
      findDuplicate({ type: 'book', data: { ...MERIT_EXAMPLES.book } }, merits),
    ).toBeUndefined();
  });

  it('con umbral 1 solo reconoce los títulos iguales salvo mayúsculas, tildes y signos', () => {
    const base = { type: 'article' as const, data: { ...MERIT_EXAMPLES.article, doi: null } };
    const finder = duplicateFinder([base], 1);
    expect(
      finder.find({
        ...base,
        data: { ...base.data, title: 'ENERGY-AWARE scheduling in heterogeneous clouds.' },
      }),
    ).toBe(base);
    expect(
      finder.find({
        ...base,
        data: { ...base.data, title: 'Energy-aware scheduling in heterogeneous cloud' },
      }),
    ).toBeUndefined();
    finder.add({ ...base, data: { ...base.data, title: 'Otro título' } });
    expect(finder.find({ ...base, data: { ...base.data, title: 'otro titulo' } })).toBeDefined();
  });
});
