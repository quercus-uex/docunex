import type { MeritProposal } from '@docunex/shared';
import { useSyncExternalStore } from 'react';

/**
 * Méritos del CVN que el usuario ha elegido pero a los que les faltan datos: los completa uno a
 * uno en el formulario de siempre y vuelve a la lista. Se guarda en `sessionStorage` para no
 * perderla al ir y volver del formulario (ni al recargar la página).
 */
export interface PendingImport {
  proposals: MeritProposal[];
  /** Claves de las propuestas ya guardadas. */
  done: string[];
}

const STORAGE_KEY = 'docunex.cvn-import';

let current: PendingImport | null = load();
const listeners = new Set<() => void>();

function load(): PendingImport | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PendingImport) : null;
  } catch {
    return null;
  }
}

function set(value: PendingImport | null) {
  current = value;
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sin almacenamiento solo se pierde la lista al recargar.
  }
  for (const listener of listeners) listener();
}

export function startPendingImport(proposals: MeritProposal[]) {
  set(proposals.length > 0 ? { proposals, done: [] } : null);
}

export function markImportDone(key: string) {
  if (current && !current.done.includes(key)) set({ ...current, done: [...current.done, key] });
}

export function hasPendingImport(): boolean {
  return current !== null;
}

export function clearPendingImport() {
  set(null);
}

export function usePendingImport(): PendingImport | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** Estado de navegación para abrir el formulario de un mérito con los datos propuestos. */
export interface MeritPrefill {
  prefill: { importKey: string; data: Record<string, unknown> };
}

export function isMeritPrefill(state: unknown): state is MeritPrefill {
  return (
    typeof state === 'object' &&
    state !== null &&
    'prefill' in state &&
    typeof (state as MeritPrefill).prefill?.importKey === 'string'
  );
}
