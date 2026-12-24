import { DEFAULT_CONTRACT_DATA, EMPTY_PROFILE_DATA } from '@docunex/shared';
import { describe, expect, it } from 'vitest';
import { type ContractSnapshot, isOutdated, type SnapshotDocument } from './snapshot.js';

const document: SnapshotDocument = {
  id: 'dni',
  name: 'DNI',
  kind: 'identity',
  status: 'ready',
  pdfKey: 'u/pdf/dni.pdf',
  pdfSize: 1000,
  pageCount: 1,
  originalKey: 'u/originals/dni.pdf',
  originalMime: 'application/pdf',
  originalSize: 1000,
  authenticity: 'none',
  issuedAt: null,
  expiresAt: null,
  detected: { socialSecurityNumber: null, idNumber: null, expiresAt: null },
};

const member = {
  id: 'a',
  lastNames: 'García',
  firstName: 'Lola',
  relationship: 'child' as const,
  birthDate: '2020-05-01',
  dependent: true,
  livesWithYou: true,
  disability: 'none' as const,
  reducedMobility: false,
  adoptionDate: null,
  exclusiveCustody: false,
  cohabitingDescendants: null,
};

function snapshot(overrides: Partial<ContractSnapshot> = {}): ContractSnapshot {
  return {
    kind: 'contract_formalization',
    profile: {
      ...EMPTY_PROFILE_DATA,
      degreeVerifications: [],
      familyMembers: [member],
    } as unknown as ContractSnapshot['profile'],
    position: {
      id: 'p',
      code: 'IN123456',
      title: null,
      area: null,
      department: null,
      center: null,
    },
    date: '2026-10-22',
    deadline: null,
    expone: 'Expone',
    solicita: 'Solicita',
    data: DEFAULT_CONTRACT_DATA,
    documents: { identity: [document] },
    ...overrides,
  };
}

describe('isOutdated', () => {
  it('no cambia al guardar otra vez el perfil ni al analizar de nuevo los documentos', () => {
    const generated = snapshot();
    const current = snapshot({
      profile: {
        ...generated.profile,
        familyMembers: [{ ...member, id: 'b' }],
      },
      documents: {
        identity: [
          {
            ...document,
            authenticity: 'code',
            detected: { socialSecurityNumber: null, idNumber: '12345678Z', expiresAt: null },
          },
        ],
      },
    });
    expect(isOutdated(current, JSON.parse(JSON.stringify(generated)) as ContractSnapshot)).toBe(
      false,
    );
  });

  it('cambia si cambia lo que se imprime o se adjunta', () => {
    const generated = snapshot();
    expect(isOutdated(snapshot({ date: '2026-10-23' }), generated)).toBe(true);
    expect(isOutdated(snapshot({ documents: {} }), generated)).toBe(true);
    expect(
      isOutdated(
        snapshot({
          profile: {
            ...generated.profile,
            familyMembers: [{ ...member, firstName: 'Ana' }],
          },
        }),
        generated,
      ),
    ).toBe(true);
  });
});
