import { Loader, Text } from '@mantine/core';
import type { SaveState } from './useAutoSave';

/** Estado del guardado automático; se anuncia al lector de pantalla sin interrumpir. */
export function SaveIndicator({ state }: { state: SaveState }) {
  return (
    <div role="status" aria-live="polite">
      {state === 'error' ? (
        <Text size="sm" c="red">
          No se pudo guardar
        </Text>
      ) : state === 'saved' ? (
        <Text size="sm" c="dimmed">
          Guardado
        </Text>
      ) : (
        <Loader size="xs" aria-label="Guardando" />
      )}
    </div>
  );
}
