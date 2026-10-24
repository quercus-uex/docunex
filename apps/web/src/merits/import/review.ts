import { answerProposal, asksIndexed, type MeritProposal } from '@docunex/shared';

/** Respuestas a "¿revista con índice?" por clave de propuesta. */
export type IndexedAnswers = Readonly<Record<string, boolean>>;

/** A partir de cuántas preguntas se ofrece responder todas a la vez. */
export const ANSWER_ALL_MIN = 3;

/**
 * Las propuestas con las respuestas del usuario aplicadas. Se responde siempre sobre la propuesta
 * original, así cambiar de respuesta no arrastra lo que pedía la anterior.
 */
export function applyIndexedAnswers(
  proposals: readonly MeritProposal[],
  answers: IndexedAnswers,
): MeritProposal[] {
  return proposals.map((proposal) => {
    const answer = answers[proposal.key];
    return answer === undefined || !asksIndexed(proposal)
      ? proposal
      : answerProposal(proposal, 'indexed', answer);
  });
}

/**
 * Responde lo mismo para todos los artículos que lo preguntan. Devuelve las respuestas y las
 * claves que se marcan (no las de méritos que el usuario ya tiene).
 */
export function answerAll(
  proposals: readonly MeritProposal[],
  answers: IndexedAnswers,
  indexed: boolean,
): { answers: IndexedAnswers; select: string[] } {
  const asked = proposals.filter(asksIndexed);
  return {
    answers: { ...answers, ...Object.fromEntries(asked.map(({ key }) => [key, indexed])) },
    select: asked.filter((proposal) => !proposal.duplicateOf).map(({ key }) => key),
  };
}
