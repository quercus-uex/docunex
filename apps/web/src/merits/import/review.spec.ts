import { MERIT_EXAMPLES, type MeritProposal, proposeMerit } from '@docunex/shared';
import { describe, expect, it } from 'vitest';
import { answerAll, applyIndexedAnswers } from './review';

const { index: _, quartile: __, ...article } = MERIT_EXAMPLES.article;

/** Artículo del CVN sin indicios de calidad: solo falta saber si la revista está indexada. */
function withoutIndex(key: string, duplicateOf: string | null = null): MeritProposal {
  return {
    ...proposeMerit(
      { type: 'article', data: { ...article, indexed: false }, unknown: ['indexed'], title: key },
      key,
    ),
    duplicateOf,
  };
}

const complete: MeritProposal = {
  ...proposeMerit({ type: 'article', data: { ...MERIT_EXAMPLES.article }, title: 'c' }, 'c'),
  duplicateOf: null,
};

describe('revisión del CVN: ¿revista con índice?', () => {
  it('sin respuesta, las propuestas no cambian', () => {
    const proposals = [withoutIndex('a'), complete];
    expect(applyIndexedAnswers(proposals, {})).toEqual(proposals);
  });

  it('"No" la deja lista en 4.c.3.b y "Sí" pide índice y cuartil', () => {
    const [no, yes] = applyIndexedAnswers([withoutIndex('a'), withoutIndex('b')], {
      a: false,
      b: true,
    });
    expect(no).toMatchObject({ missing: [], cvSection: '4.c.3.b', data: { indexed: false } });
    expect(yes!.data.indexed).toBe(true);
    expect(yes!.missing.map((m) => m.field)).toEqual(['index', 'quartile']);
  });

  it('ignora respuestas para propuestas que no lo preguntan', () => {
    expect(applyIndexedAnswers([complete], { c: false })).toEqual([complete]);
  });

  it('responder para todos marca solo los que no están ya en tus méritos', () => {
    const proposals = [withoutIndex('a'), withoutIndex('b', 'm1'), complete];
    const result = answerAll(proposals, { a: true }, false);
    expect(result.answers).toEqual({ a: false, b: false });
    expect(result.select).toEqual(['a']);
  });
});
