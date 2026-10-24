import type { MeritProposal } from '@docunex/shared';
import { useSyncExternalStore } from 'react';

/**
 * Méritos del CVN que el usuario ha elegido pero a los que les faltan datos: los completa uno a
 * uno en el formulario de siempre y vuelve a la lista. Se guarda en `sessionStorage` para no
 * perderla al ir y volver del formulario (ni al recargar la página), junto con el usuario: en un
 * ordenador compartido, quien entre después no ve ni guarda las propuestas de otro (se descarta al
 * cerrar la sesión o al cambiar de usuario, ver `setPendingImportOwner`).
 */
export interface PendingImport {
  /** Usuario que hizo la importación. */
  userId: string;
  proposals: MeritProposal[];
  /** Claves de las propuestas ya guardadas. */
  done: string[];
}

const STORAGE_KEY = 'docunex.cvn-import';

/** Lo guardado, sea de quien sea. */
let stored: PendingImport | null = load();
/** Usuario de la sesión, cuando ya se sabe. */
let owner: string | null = null;
/** Lo que se muestra: solo si es del usuario de la sesión. */
let current: PendingImport | null = null;
const listeners = new Set<() => void>();

function publish() {
  current = stored && stored.userId === owner ? stored : null;
  for (const listener of listeners) listener();
}

function load(): PendingImport | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PendingImport) : null;
  } catch {
    return null;
  }
}

function set(value: PendingImport | null) {
  stored = value;
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sin almacenamiento solo se pierde la lista al recargar.
  }
  publish();
}

/**
 * Usuario de la sesión (`null` sin sesión). Lo llama la caché de consultas cada vez que cambia la
 * sesión: si lo guardado es de otro usuario (o ya no hay sesión), se descarta.
 */
export function setPendingImportOwner(userId: string | null) {
  owner = userId;
  if (stored && stored.userId !== userId) set(null);
  else publish();
}

export function startPendingImport(proposals: MeritProposal[]) {
  set(owner && proposals.length > 0 ? { userId: owner, proposals, done: [] } : null);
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
