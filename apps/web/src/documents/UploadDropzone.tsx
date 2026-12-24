import {
  ACCEPTED_UPLOAD_TYPES,
  type DocumentKind,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
} from '@docunex/shared';
import { Group, Stack, Text } from '@mantine/core';
import { Dropzone } from '@mantine/dropzone';
import { IconFileUpload, IconUpload, IconX } from '@tabler/icons-react';
import { CameraCaptureButton } from './CameraCaptureButton';
import { notifyDropRejections } from './uploadNotifications';
import { useDocumentUpload } from './useDocumentUpload';

const accept = Object.fromEntries(
  Object.entries(ACCEPTED_UPLOAD_TYPES).map(([mime, extensions]) => [mime, [...extensions]]),
);

export function UploadDropzone({ kind }: { kind?: DocumentKind }) {
  const upload = useDocumentUpload({ kind });

  return (
    <Stack gap="xs">
      <Dropzone
        onDrop={upload.start}
        onReject={notifyDropRejections}
        accept={accept}
        maxSize={MAX_UPLOAD_BYTES}
        maxFiles={MAX_UPLOAD_FILES}
        loading={upload.isPending}
      >
        <Group justify="center" gap="lg" mih={110} style={{ pointerEvents: 'none' }}>
          <Dropzone.Accept>
            <IconUpload size={40} stroke={1.5} />
          </Dropzone.Accept>
          <Dropzone.Reject>
            <IconX size={40} stroke={1.5} />
          </Dropzone.Reject>
          <Dropzone.Idle>
            <IconFileUpload size={40} stroke={1.5} />
          </Dropzone.Idle>
          <Stack gap={4}>
            <Text size="lg">Arrastra aquí tus documentos o haz clic para elegirlos</Text>
            <Text size="sm" c="dimmed">
              PDF o imágenes (JPG, PNG, TIFF, WebP), hasta {MAX_UPLOAD_FILES} ficheros de 50 MB.
              {!kind && ' Después te propondremos el tipo de cada uno.'}
            </Text>
          </Stack>
        </Group>
      </Dropzone>
      <CameraCaptureButton
        kind={kind}
        fullWidth
        loading={upload.isPending}
        onSubmit={(files, name) => upload.send({ files, combine: true, name })}
      />
      {upload.modal}
    </Stack>
  );
}
