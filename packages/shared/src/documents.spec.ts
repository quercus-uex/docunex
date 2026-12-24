import { describe, expect, it } from 'vitest';
import { type DocumentDto, pendingReadExpiry, slotCandidates } from './documents.js';

type Candidate = Parameters<typeof slotCandidates>[0][number];

function doc(id: string, overrides: Partial<DocumentDto> = {}): Candidate {
  return {
    id,
    kind: 'transcript',
    status: 'ready',
    issuedAt: null,
    createdAt: '2026-10-01T10:00:00.000Z',
    suggestion: null,
    newerVersionId: null,
    ...overrides,
  };
}

const ids = (documents: Candidate[]) => documents.map((document) => document.id);

describe('slotCandidates', () => {
  it('propone los de esos tipos, sin errores, sin versiones anteriores ni los ya usados', () => {
    const result = slotCandidates(
      [
        doc('antiguo', { issuedAt: '2026-01-10' }),
        doc('reciente', { issuedAt: '2026-09-10' }),
        doc('error', { status: 'error' }),
        doc('sustituido', { newerVersionId: 'reciente' }),
        doc('usado'),
        doc('titulo', { kind: 'degree' }),
      ],
      ['transcript'],
      new Set(['usado']),
    );
    expect(ids(result)).toEqual(['reciente', 'antiguo']);
  });

  it('antepone los que son de esos tipos según su contenido', () => {
    const result = slotCandidates(
      [
        doc('parece-titulo', {
          createdAt: '2026-10-20T10:00:00.000Z',
          suggestion: { kind: 'degree', name: null, issuedAt: null, expiresAt: null },
        }),
        doc('certificacion'),
        doc('parece-certificacion', {
          kind: 'other',
          suggestion: { kind: 'transcript', name: null, issuedAt: null, expiresAt: null },
        }),
      ],
      ['transcript'],
    );
    expect(ids(result)).toEqual(['certificacion', 'parece-certificacion', 'parece-titulo']);
  });
});

describe('pendingReadExpiry', () => {
  it('la caducidad leída cuenta mientras el usuario no decida la caducidad', () => {
    expect(pendingReadExpiry({ expiresAt: null, expiryReviewed: false }, '2026-01-31')).toBe(
      '2026-01-31',
    );
    expect(pendingReadExpiry({ expiresAt: null, expiryReviewed: false }, undefined)).toBeNull();
  });

  it('deja de contar si el usuario pone una fecha o la deja vacía a propósito', () => {
    expect(pendingReadExpiry({ expiresAt: '2031-05-12', expiryReviewed: true }, '2026-01-31')).toBe(
      null,
    );
    expect(pendingReadExpiry({ expiresAt: null, expiryReviewed: true }, '2026-01-31')).toBeNull();
    // Documentos de antes de registrar la decisión que ya tenían fecha.
    expect(
      pendingReadExpiry({ expiresAt: '2031-05-12', expiryReviewed: false }, '2026-01-31'),
    ).toBe(null);
  });
});
