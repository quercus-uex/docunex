import { ActionIcon, Group, Paper, Stack, Text } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconTrash } from '@tabler/icons-react';
import { FileThumbnail } from './FileThumbnail';

/**
 * Ficheros que se van a unir, en su orden: miniatura, nombre (o «Página N») y botones para
 * ordenarlos y, si se da `onRemove`, quitarlos.
 */
export function OrderedFileList({
  files,
  onMove,
  onRemove,
  pageLabels = false,
}: {
  files: readonly File[];
  onMove: (index: number, offset: -1 | 1) => void;
  onRemove?: (index: number) => void;
  /** Nombra cada fichero por su posición («Página 1») en lugar de por su nombre (fotos). */
  pageLabels?: boolean;
}) {
  return (
    <Stack gap="xs" component="ol" p={0} m={0} style={{ listStyle: 'none' }}>
      {files.map((file, index) => {
        const label = pageLabels ? `Página ${index + 1}` : file.name;
        return (
          // El mismo fichero puede elegirse dos veces: la clave es la posición.
          <Paper key={index} component="li" withBorder p={6}>
            <Group gap="sm" wrap="nowrap">
              <FileThumbnail file={file} />
              <Text size="sm" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                {pageLabels ? label : `${index + 1}. ${label}`}
              </Text>
              <Group gap={0} wrap="nowrap">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="lg"
                  aria-label={`Subir ${label}`}
                  disabled={index === 0}
                  onClick={() => onMove(index, -1)}
                >
                  <IconArrowUp size={18} />
                </ActionIcon>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="lg"
                  aria-label={`Bajar ${label}`}
                  disabled={index === files.length - 1}
                  onClick={() => onMove(index, 1)}
                >
                  <IconArrowDown size={18} />
                </ActionIcon>
                {onRemove && (
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    size="lg"
                    aria-label={`Quitar ${label}`}
                    onClick={() => onRemove(index)}
                  >
                    <IconTrash size={18} />
                  </ActionIcon>
                )}
              </Group>
            </Group>
          </Paper>
        );
      })}
    </Stack>
  );
}
