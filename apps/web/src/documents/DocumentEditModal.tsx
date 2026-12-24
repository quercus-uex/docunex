import {
  DOCUMENT_KIND_LABELS,
  type DocumentDto,
  type DocumentKind,
  EXPIRING_KINDS,
  updateDocumentSchema,
} from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Anchor,
  Button,
  Divider,
  Group,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import { IconBulb } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { applyServerErrors } from '../api/validation';
import { formatBytes, formatIsoDate } from '../utils/format';
import { documentFileUrl, useDismissSuggestion, useUpdateDocument } from './api';
import { AUTHENTICITY_HELP, GROUPED_KIND_OPTIONS } from './kinds';

const formSchema = updateDocumentSchema.required();

export function DocumentEditModal({
  document,
  onClose,
}: {
  document: DocumentDto | null;
  onClose: () => void;
}) {
  return (
    <Modal opened={document !== null} onClose={onClose} title="Editar documento">
      {document && <EditForm key={document.id} document={document} onClose={onClose} />}
    </Modal>
  );
}

/**
 * «Sugerido: … · Usar», bajo un campo cuyo valor propuesto no coincide con el actual; `extra`, otra
 * acción tras «Usar».
 */
function Suggested({
  children,
  onUse,
  extra,
}: {
  children: ReactNode;
  onUse: () => void;
  extra?: ReactNode;
}) {
  return (
    <Group gap={6} wrap="nowrap" align="flex-start" mt={4}>
      <IconBulb
        size={18}
        color="var(--mantine-color-yellow-filled)"
        style={{ flexShrink: 0, marginTop: 2 }}
        aria-hidden
      />
      <Text size="sm">
        Sugerido: <strong>{children}</strong> ·{' '}
        <Anchor component="button" type="button" size="sm" fw={600} onClick={onUse}>
          Usar
        </Anchor>
        {extra && <> · {extra}</>}
      </Text>
    </Group>
  );
}

function EditForm({ document, onClose }: { document: DocumentDto; onClose: () => void }) {
  const update = useUpdateDocument();
  const dismiss = useDismissSuggestion();
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: document.name,
      kind: document.kind,
      issuedAt: document.issuedAt,
      expiresAt: document.expiresAt,
    },
  });
  const [name, kind, issuedAt, expiresAt] = useWatch({
    control,
    name: ['name', 'kind', 'issuedAt', 'expiresAt'],
  });
  const suggestion = document.suggestion;
  const use = { shouldDirty: true, shouldValidate: true } as const;
  // Solo caducan los documentos de identidad y de residencia.
  const expires = EXPIRING_KINDS.includes(kind);
  // Caducidad leída en el documento que aún no ha decidido el usuario: sigue avisando aunque cambie
  // otros datos, así que la caducidad solo se envía si el usuario la toca (o usa la leída).
  const readExpiry = suggestion?.expiresAt ?? document.detected.expiresAt;
  const [expiryDecided, setExpiryDecided] = useState(false);
  const decideExpiry = (value: string | null) => {
    setValue('expiresAt', value, use);
    setExpiryDecided(true);
  };

  const submit = handleSubmit(({ expiresAt: newExpiry, ...input }) =>
    update.mutate(
      {
        id: document.id,
        input: {
          ...input,
          ...(expires
            ? expiryDecided && { expiresAt: newExpiry }
            : // Un documento que no caduca no tiene fecha de caducidad.
              document.expiresAt !== null && { expiresAt: null }),
        },
      },
      {
        onSuccess: () => {
          notifications.show({ color: 'green', message: 'Documento actualizado' });
          onClose();
        },
        onError: (error) => {
          if (!applyServerErrors(error, setError)) {
            notifications.show({
              color: 'red',
              title: 'No se pudo guardar',
              message: error.message,
            });
          }
        },
      },
    ),
  );

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <div>
          <TextInput
            label="Nombre"
            description="Es el nombre que aparecerá en la hoja índice del expediente."
            error={errors.name?.message}
            {...register('name')}
          />
          {suggestion?.name && suggestion.name !== name && (
            <Suggested onUse={() => setValue('name', suggestion.name ?? name, use)}>
              «{suggestion.name}»
            </Suggested>
          )}
        </div>
        <div>
          <Controller
            control={control}
            name="kind"
            render={({ field }) => (
              <Select
                label="Tipo"
                data={GROUPED_KIND_OPTIONS}
                allowDeselect={false}
                searchable
                value={field.value}
                onChange={(value) => value && field.onChange(value as DocumentKind)}
                error={errors.kind?.message}
                comboboxProps={{ withinPortal: true }}
              />
            )}
          />
          {suggestion?.kind && suggestion.kind !== kind && (
            <Suggested onUse={() => setValue('kind', suggestion.kind ?? kind, use)}>
              {DOCUMENT_KIND_LABELS[suggestion.kind]}
            </Suggested>
          )}
        </div>
        <div>
          <Controller
            control={control}
            name="issuedAt"
            render={({ field }) => (
              <DateInput
                label="Fecha de emisión"
                placeholder="Opcional"
                valueFormat="DD/MM/YYYY"
                clearable
                value={field.value}
                onChange={field.onChange}
                error={errors.issuedAt?.message}
              />
            )}
          />
          {suggestion?.issuedAt && suggestion.issuedAt !== issuedAt && (
            <Suggested onUse={() => setValue('issuedAt', suggestion.issuedAt, use)}>
              {formatIsoDate(suggestion.issuedAt)}
            </Suggested>
          )}
        </div>
        {expires && (
          <div>
            <Controller
              control={control}
              name="expiresAt"
              render={({ field }) => (
                <DateInput
                  label="Válido hasta"
                  description="Fecha de caducidad. Déjala vacía si es permanente."
                  placeholder="Opcional"
                  valueFormat="DD/MM/YYYY"
                  clearable
                  value={field.value}
                  onChange={(value) => {
                    field.onChange(value);
                    setExpiryDecided(true);
                  }}
                  error={errors.expiresAt?.message}
                />
              )}
            />
            {readExpiry && readExpiry !== expiresAt && (
              <Suggested
                onUse={() => decideExpiry(readExpiry)}
                extra={
                  !expiryDecided && (
                    <Anchor
                      component="button"
                      type="button"
                      size="sm"
                      fw={600}
                      onClick={() => decideExpiry(null)}
                    >
                      Es permanente
                    </Anchor>
                  )
                }
              >
                {formatIsoDate(readExpiry)}
              </Suggested>
            )}
            {readExpiry && expiryDecided && expiresAt === null && (
              <Text size="sm" c="dimmed" mt={4}>
                Se guardará como permanente.
              </Text>
            )}
          </div>
        )}

        <Divider label="Detalles" labelPosition="left" />
        <DocumentDetails document={document} />

        <Group justify="space-between" gap="sm">
          {suggestion ? (
            <Button
              variant="subtle"
              color="gray"
              loading={dismiss.isPending}
              onClick={() =>
                dismiss.mutate(document.id, {
                  onSuccess: () => {
                    notifications.show({ message: 'Sugerencia descartada' });
                    onClose();
                  },
                })
              }
            >
              Descartar sugerencia
            </Button>
          ) : (
            <span />
          )}
          <Group gap="sm">
            <Button variant="default" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={update.isPending}>
              Guardar
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </div>
  );
}

/** Datos técnicos del documento, que no hacen falta en la lista. */
function DocumentDetails({ document }: { document: DocumentDto }) {
  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="sm">
        <Detail label="Fichero original">
          <Anchor href={documentFileUrl(document.id, 'original')} target="_blank" size="sm">
            {document.originalFilename}
          </Anchor>
        </Detail>
        <Detail label="Subido el">{formatIsoDate(document.createdAt.slice(0, 10))}</Detail>
        <Detail label="Páginas">{document.pageCount ?? '—'}</Detail>
        <Detail label="Tamaño">{formatBytes(document.pdfSize ?? document.originalSize)}</Detail>
      </SimpleGrid>
      {document.authenticity && document.authenticity !== 'none' && (
        <Text size="sm">{AUTHENTICITY_HELP[document.authenticity]}</Text>
      )}
    </Stack>
  );
}
