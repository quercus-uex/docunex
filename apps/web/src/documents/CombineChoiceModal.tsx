import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useState } from 'react';
import { moveItem } from './files';
import { OrderedFileList } from './OrderedFileList';

/**
 * Una sola pregunta al elegir varios ficheros: ¿son páginas del mismo documento (las dos caras del
 * DNI) o documentos distintos? La opción propuesta (`defaultCombine`) es el botón principal.
 */
export function CombineChoiceModal({
  files,
  defaultCombine,
  onChoose,
  onClose,
}: {
  /** Ficheros elegidos; `null` con el diálogo cerrado. */
  files: File[] | null;
  defaultCombine: boolean;
  onChoose: (files: File[], combine: boolean) => void;
  onClose: () => void;
}) {
  const mobile = useMediaQuery('(max-width: 36em)');
  return (
    <Modal
      opened={files !== null}
      onClose={onClose}
      title="¿Un documento o varios?"
      fullScreen={mobile}
      size="lg"
    >
      {files && (
        <Choice
          key={files.map((file) => file.name).join('/')}
          initial={files}
          defaultCombine={defaultCombine}
          onChoose={onChoose}
        />
      )}
    </Modal>
  );
}

function Choice({
  initial,
  defaultCombine,
  onChoose,
}: {
  initial: File[];
  defaultCombine: boolean;
  onChoose: (files: File[], combine: boolean) => void;
}) {
  const [files, setFiles] = useState(initial);
  return (
    <Stack>
      <Text>
        Has elegido {files.length} ficheros. Si son páginas del mismo documento (por ejemplo, el
        anverso y el reverso del DNI), los unimos en un solo PDF en este orden.
      </Text>
      <OrderedFileList
        files={files}
        onMove={(index, offset) => setFiles((current) => moveItem(current, index, offset))}
      />
      <Group justify="flex-end" gap="sm">
        <Button
          variant={defaultCombine ? 'default' : 'filled'}
          onClick={() => onChoose(files, false)}
          data-autofocus={!defaultCombine || undefined}
        >
          Son documentos distintos
        </Button>
        <Button
          variant={defaultCombine ? 'filled' : 'default'}
          onClick={() => onChoose(files, true)}
          data-autofocus={defaultCombine || undefined}
        >
          Son páginas del mismo documento
        </Button>
      </Group>
    </Stack>
  );
}
