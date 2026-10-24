import { DOCUMENT_KIND_LABELS, type DocumentDto, type DocumentKind } from '@docunex/shared';
import { Anchor, Button, FileButton, Group, Select, Stack } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { documentFileUrl, useDocuments } from '../documents/api';
import { CameraCaptureButton } from '../documents/CameraCaptureButton';
import { useDocumentUpload } from '../documents/useDocumentUpload';

/** Tipos que sirven como copia del documento de identidad: se ofrecen primero. */
const IDENTITY_KINDS: readonly DocumentKind[] = ['identity', 'nie', 'passport'];

function isIdentity(document: DocumentDto): boolean {
  return (
    IDENTITY_KINDS.includes(document.kind) ||
    (document.suggestion?.kind != null && IDENTITY_KINDS.includes(document.suggestion.kind))
  );
}

function option(document: DocumentDto) {
  return {
    value: document.id,
    label: `${document.name} (${DOCUMENT_KIND_LABELS[document.kind]}${
      document.newerVersionId ? ', versión anterior' : ''
    })`,
  };
}

/** Selector de la copia del DNI entre los documentos subidos, con opción de subir una nueva. */
export function IdDocumentField({
  value,
  onChange,
  error,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  error?: string;
}) {
  const { data: documents = [] } = useDocuments();
  // Si se suben varios (anverso y reverso por separado), se elige el primero.
  const upload = useDocumentUpload({
    kind: 'identity',
    onUploaded: ([id]) => id && onChange(id),
  });

  const identity = documents.filter(isIdentity);
  const others = documents.filter((document) => !isIdentity(document));
  const data = [
    ...(identity.length > 0
      ? [{ group: 'Documentos de identidad', items: identity.map(option) }]
      : []),
    ...(others.length > 0 ? [{ group: 'Otros documentos', items: others.map(option) }] : []),
  ];

  return (
    <Stack gap="xs">
      <Group align="flex-end">
        <Select
          label="Documento"
          description="Se usa en la solicitud de plaza y, de partida, en la formalización del contrato"
          placeholder="Elige la copia del DNI, NIE o pasaporte"
          data={data}
          value={value}
          onChange={onChange}
          searchable
          clearable
          nothingFoundMessage="No hay documentos"
          error={error}
          style={{ flex: 1, minWidth: 'min(100%, 16rem)' }}
        />
        <FileButton
          onChange={upload.start}
          accept="application/pdf,image/jpeg,image/png,image/tiff,image/webp"
          multiple
        >
          {(props) => (
            <Button
              {...props}
              variant="default"
              leftSection={<IconUpload size={16} />}
              loading={upload.isPending}
            >
              Subir copia
            </Button>
          )}
        </FileButton>
        <CameraCaptureButton
          kind="identity"
          loading={upload.isPending}
          onSubmit={(files, name) => upload.send({ files, combine: true, name })}
        />
      </Group>
      {upload.modal}
      {value && (
        <Anchor href={documentFileUrl(value)} target="_blank" size="sm">
          Ver el documento seleccionado
        </Anchor>
      )}
    </Stack>
  );
}
