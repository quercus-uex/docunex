import type { DocumentKind } from '@docunex/shared';
import { Button, type ButtonProps, Group, Modal, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconCamera, IconCameraPlus } from '@tabler/icons-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { moveItem, photoDocumentName, renamePhoto } from './files';
import { OrderedFileList } from './OrderedFileList';

/**
 * «Hacer foto», solo en pantallas táctiles (móvil o tableta): abre la cámara y deja hacer varias
 * fotos seguidas (las dos caras del DNI, cada página del libro de familia), ordenarlas y quitarlas, y
 * subirlas como un único documento.
 */
export function CameraCaptureButton({
  kind,
  onSubmit,
  loading,
  disabled,
  ...buttonProps
}: {
  /** Tipo con el que se suben: da nombre al documento. */
  kind?: DocumentKind;
  /** Sube las fotos, en su orden, como un documento; resuelve `true` si ha ido bien. */
  onSubmit: (photos: File[], name: string) => Promise<boolean>;
  loading?: boolean;
  disabled?: boolean;
} & Pick<ButtonProps, 'fullWidth' | 'size'>) {
  const touch = useMediaQuery('(pointer: coarse)');
  const mobile = useMediaQuery('(max-width: 36em)');
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [opened, setOpened] = useState(false);
  const name = photoDocumentName(kind);

  if (!touch) return null;

  // Abrir la cámara tiene que ser respuesta directa a un toque: no puede esperar a nada.
  const takePhoto = () => input.current?.click();
  const onCapture = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    // Permite volver a elegir el mismo fichero.
    event.currentTarget.value = '';
    if (!file) return;
    setPhotos((current) => [...current, file]);
    setOpened(true);
  };
  const close = () => {
    setOpened(false);
    setPhotos([]);
  };
  const submit = async () => {
    const files = photos.map((photo, index) => renamePhoto(photo, name, index));
    if (await onSubmit(files, name)) close();
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={onCapture}
      />
      <Button
        variant="default"
        leftSection={<IconCamera size={16} />}
        onClick={takePhoto}
        disabled={disabled}
        {...buttonProps}
      >
        Hacer foto
      </Button>
      <Modal opened={opened} onClose={close} title="Fotos del documento" fullScreen={mobile}>
        <Stack>
          <Text size="sm" c="dimmed">
            Haz una foto de cada cara o página, con buena luz y sin reflejos. Se suben juntas como
            un solo documento, en este orden.
          </Text>
          {photos.length > 0 && (
            <OrderedFileList
              files={photos}
              pageLabels
              onMove={(index, offset) => setPhotos((current) => moveItem(current, index, offset))}
              onRemove={(index) =>
                setPhotos((current) => current.filter((_, other) => other !== index))
              }
            />
          )}
          <Button
            variant="light"
            leftSection={<IconCameraPlus size={18} />}
            onClick={takePhoto}
            disabled={loading}
          >
            {photos.length > 0 ? 'Hacer otra foto' : 'Hacer foto'}
          </Button>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={close} disabled={loading}>
              Cancelar
            </Button>
            <Button onClick={() => void submit()} loading={loading} disabled={photos.length === 0}>
              Subir como un documento
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
