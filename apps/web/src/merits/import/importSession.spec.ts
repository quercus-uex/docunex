import { MERIT_EXAMPLES, type MeritProposal, proposeMerit } from '@docunex/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const proposal: MeritProposal = {
  ...proposeMerit({ type: 'article', data: { ...MERIT_EXAMPLES.article }, title: 'a' }, 'a'),
  duplicateOf: null,
};

/** `sessionStorage` en memoria, compartido entre «recargas» del módulo. */
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

/** Carga el módulo de cero, como al recargar la página. */
async function reload() {
  vi.resetModules();
  return import('./importSession');
}

describe('importación del CVN pendiente', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', memoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('se conserva al recargar para el mismo usuario', async () => {
    const first = await reload();
    first.setPendingImportOwner('ana');
    first.startPendingImport([proposal]);
    expect(first.hasPendingImport()).toBe(true);

    const second = await reload();
    expect(second.hasPendingImport()).toBe(false); // Aún no se sabe de quién es la sesión.
    second.setPendingImportOwner('ana');
    expect(second.hasPendingImport()).toBe(true);
  });

  it('se descarta si entra otro usuario o se cierra la sesión', async () => {
    const first = await reload();
    first.setPendingImportOwner('ana');
    first.startPendingImport([proposal]);

    const afterReload = await reload();
    afterReload.setPendingImportOwner('luis');
    expect(afterReload.hasPendingImport()).toBe(false);
    // Ni vuelve si entra de nuevo quien la hizo: se ha borrado.
    afterReload.setPendingImportOwner('ana');
    expect(afterReload.hasPendingImport()).toBe(false);

    afterReload.startPendingImport([proposal]);
    afterReload.setPendingImportOwner(null);
    expect(afterReload.hasPendingImport()).toBe(false);
  });

  it('sin sesión no se guarda nada', async () => {
    const module = await reload();
    module.startPendingImport([proposal]);
    expect(module.hasPendingImport()).toBe(false);
  });
});
