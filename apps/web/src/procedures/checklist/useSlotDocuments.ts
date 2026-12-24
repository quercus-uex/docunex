import type { ProcedureDto } from '@docunex/shared';
import { useRef, useState } from 'react';
import { useSetSlotDocuments } from '../api';
import { useAutoSave } from '../useAutoSave';

type Slots = Partial<Record<string, string[]>>;

/**
 * Nuevo contenido de un hueco: la lista entera o una función que la calcula a partir de la actual
 * (para no partir de una lista vieja si el cambio llega tarde, p. ej. al acabar una subida).
 */
export type SlotUpdate = string[] | ((current: string[]) => string[]);

/** Sin repetidos: la API rechaza un hueco con el mismo documento dos veces. */
const unique = (ids: readonly string[]) => [...new Set(ids)];

const same = (a: readonly string[] = [], b: readonly string[] = []) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

/**
 * Documentos de los huecos de un trámite, editados en local y guardados solos: solo se envían los
 * huecos que han cambiado desde el último guardado.
 */
export function useSlotDocuments(procedure: ProcedureDto) {
  const [slots, setSlots] = useState<Slots>(procedure.documents);
  const saved = useRef<Slots>(procedure.documents);
  const save = useSetSlotDocuments(procedure.id);
  const state = useAutoSave(slots, async (next) => {
    for (const [slot, ids = []] of Object.entries(next)) {
      if (same(saved.current[slot], ids)) continue;
      await save.mutateAsync({ slot, documentIds: ids });
      saved.current = { ...saved.current, [slot]: ids };
    }
  });
  const setSlot = (slot: string, update: SlotUpdate) =>
    setSlots((current) => {
      const ids = typeof update === 'function' ? update(current[slot] ?? []) : update;
      return { ...current, [slot]: unique(ids) };
    });
  /** Añade documentos a varios huecos a la vez (p. ej. todos los propuestos). */
  const addMany = (additions: { slot: string; id: string }[]) =>
    setSlots((current) => {
      const next = { ...current };
      for (const { slot, id } of additions) {
        const ids = next[slot] ?? [];
        if (!ids.includes(id)) next[slot] = [...ids, id];
      }
      return next;
    });
  const used = new Set(Object.values(slots).flatMap((ids) => ids ?? []));
  return { slots, setSlot, addMany, used, state };
}
