import type { DocumentDto, ProcedureDto, ProfileDto } from '@docunex/shared';
import { describe, expect, it } from 'vitest';
import { welcomeSteps } from './welcome';

function document(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return { id: 'd1', status: 'ready', suggestion: null, ...overrides } as DocumentDto;
}

const profile = { firstName: 'Lucía', lastNames: 'Fernández', dni: '12345678Z' } as ProfileDto;
const procedure = { id: 'p1' } as ProcedureDto;

describe('bienvenida', () => {
  it('empieza con los tres pasos pendientes', () => {
    const steps = welcomeSteps([], [], undefined);
    expect(steps.map((step) => step.done)).toEqual([false, false, false]);
    expect(steps[0]!.to).toBe('/documentos');
  });

  it('pide revisar las propuestas antes que el perfil', () => {
    const pending = document({
      suggestion: { kind: 'identity', name: null, issuedAt: null, expiresAt: null },
    });
    const steps = welcomeSteps([pending], [], profile);
    expect(steps.map((step) => step.done)).toEqual([true, false, false]);
    expect(steps[1]!.to).toBe('/documentos#revisar');
  });

  it('con los documentos revisados, lleva al perfil si faltan datos básicos', () => {
    const steps = welcomeSteps([document()], [], { ...profile, dni: null } as ProfileDto);
    expect(steps[1]).toMatchObject({ done: false, to: '/perfil' });
  });

  it('no da por revisado lo que se está procesando', () => {
    const steps = welcomeSteps([document({ status: 'processing' })], [], profile);
    expect(steps[1]!.done).toBe(false);
  });

  it('marca los tres pasos cuando ya hay un trámite', () => {
    const steps = welcomeSteps([document()], [procedure], profile);
    expect(steps.map((step) => step.done)).toEqual([true, true, true]);
  });
});
