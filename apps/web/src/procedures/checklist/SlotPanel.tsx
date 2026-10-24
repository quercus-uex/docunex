import {
  ACCEPTED_UPLOAD_TYPES,
  DOCUMENT_KIND_GROUPS,
  DOCUMENT_KIND_LABELS,
  type DocumentDto,
  type DocumentKind,
  documentDate,
  MAX_MERIT_DOCUMENTS,
  slotCandidates,
} from '@docunex/shared';
import {
  ActionIcon,
  Anchor,
  Button,
  FileButton,
  Group,
  Menu,
  Paper,
  Select,
  Stack,
  Text,
  ThemeIcon,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconArrowDown,
  IconArrowUp,
  IconDots,
  IconEdit,
  IconFileText,
  IconRefresh,
  IconSparkles,
  IconUpload,
  IconX,
} from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  documentFileUrl,
  useAcceptSuggestion,
  useUpdateDocument,
  useUploadDocuments,
} from '../../documents/api';
import { DocumentEditModal } from '../../documents/DocumentEditModal';
import { DocumentStatusBadge } from '../../documents/DocumentStatusBadge';
import { notifyUploadResults } from '../../documents/uploadNotifications';
import { formatIsoDate } from '../../utils/format';
import { Disclosure } from '../ui';
import type { SlotUpdate } from './useSlotDocuments';

const ACCEPT = Object.keys(ACCEPTED_UPLOAD_TYPES).join(',');

/** Cuántas propuestas se enseñan en cada hueco. */
const MAX_PROPOSALS = 3;

/** Primera frase de una ayuda y el resto, para enseñar el resto bajo "Más información". */
function splitHelp(help: string): [string, string | null] {
  const match = /^(.+?\.)\s+(?=[A-ZÁÉÍÓÚÑ¿])(.+)$/s.exec(help);
  return match ? [match[1]!, match[2]!] : [help, null];
}

/** Tipo propuesto para un documento aportado, con «Aplicar» para aceptar la propuesta entera. */
function SuggestionHint({
  document,
  hint,
  readOnly,
}: {
  document: DocumentDto;
  hint: string;
  readOnly: boolean;
}) {
  const accept = useAcceptSuggestion();
  return (
    <Text size="xs" c="dimmed" mt={2}>
      {hint}.{' '}
      {readOnly ? (
        <Anchor component={Link} to="/documentos#revisar" inherit>
          Ver en Documentos
        </Anchor>
      ) : (
        <Anchor
          component="button"
          type="button"
          inherit
          disabled={accept.isPending}
          onClick={() =>
            accept.mutate(document, {
              onError: (error) =>
                notifications.show({
                  color: 'red',
                  title: 'No se pudo aplicar',
                  message: error.message,
                }),
            })
          }
        >
          Aplicar la propuesta
        </Anchor>
      )}
    </Text>
  );
}

/** "Parece un informe médico": tipo que DocUNEx ha deducido del contenido y aún no se ha aceptado. */
function suggestionHint(document: DocumentDto): string | null {
  const kind = document.suggestion?.kind;
  if (!kind || kind === document.kind) return null;
  return `Parece: ${DOCUMENT_KIND_LABELS[kind].toLowerCase()}`;
}

/**
 * Contenido desplegado de un hueco de documentos: ayuda, documentos aportados (quitar, ordenar,
 * cambiar por la versión nueva), documentos propuestos, elegir otro ya subido o subir uno nuevo.
 */
export function SlotPanel({
  help,
  note,
  value,
  onChange,
  slotIds = value,
  documents,
  candidateKinds,
  accepts,
  exclude,
  uploadKind,
  readOnly,
  kindChoices,
}: {
  help: string;
  /** Aviso breve bajo la ayuda (p. ej. que debe ser un original electrónico). */
  note?: string;
  value: string[];
  /** Recibe la lista nueva o, mejor, una función que la calcula a partir de la actual. */
  onChange: (update: SlotUpdate) => void;
  /**
   * Todos los documentos del hueco, si `value` es solo una parte (una fila de un hueco repartido):
   * no se ofrecen para no repetirlos.
   */
  slotIds?: readonly string[];
  /** Todos los documentos del usuario. */
  documents: DocumentDto[];
  /** Tipos de documento que se proponen para este hueco. */
  candidateKinds: readonly DocumentKind[];
  /** Filtro adicional de los documentos propuestos. */
  accepts?: (document: DocumentDto) => boolean;
  /** Documentos que ya se usan en el trámite: no se proponen. */
  exclude: ReadonlySet<string>;
  uploadKind: DocumentKind;
  readOnly: boolean;
  /** Si se da, cada documento aportado muestra un selector para cambiar su tipo entre estos. */
  kindChoices?: readonly DocumentKind[];
}) {
  const upload = useUploadDocuments();
  const [editing, setEditing] = useState<DocumentDto | null>(null);
  const byId = new Map(documents.map((document) => [document.id, document]));
  const full = value.length >= MAX_MERIT_DOCUMENTS;
  const [short, long] = splitHelp(help);

  // Todos los cambios parten de la lista actual, no de la de este render: una subida que acaba tarde
  // no deshace lo que se haya cambiado mientras tanto.
  const add = (ids: string[]) =>
    onChange((current) => {
      const next = [...current];
      for (const id of ids) if (!next.includes(id)) next.push(id);
      return next.slice(0, MAX_MERIT_DOCUMENTS);
    });
  const move = (id: string, offset: number) =>
    onChange((current) => {
      const index = current.indexOf(id);
      const target = index + offset;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      next.splice(index, 1);
      next.splice(target, 0, id);
      return next;
    });
  const remove = (id: string) => onChange((current) => current.filter((other) => other !== id));
  const replace = (id: string, newer: string) =>
    onChange((current) =>
      current.includes(newer)
        ? current.filter((other) => other !== id)
        : current.map((other) => (other === id ? newer : other)),
    );
  const uploadFiles = (files: File[]) => {
    if (files.length === 0) return;
    upload.mutate(
      { files, kind: uploadKind },
      {
        onSuccess: (results) => {
          notifyUploadResults(results);
          add(
            results.flatMap((result) => (result.status === 'rejected' ? [] : [result.document.id])),
          );
        },
        onError: (error) =>
          notifications.show({ color: 'red', title: 'No se pudo subir', message: error.message }),
      },
    );
  };

  // Las versiones nuevas de lo aportado ya se ofrecen con "Usar la nueva".
  const newer = value.flatMap((id) => byId.get(id)?.newerVersionId ?? []);
  const inSlot = new Set([...slotIds, ...value]);
  const taken = new Set([...exclude, ...inSlot, ...newer]);
  const proposals = readOnly
    ? []
    : slotCandidates(documents, candidateKinds, taken)
        .filter((document) => !accepts || accepts(document))
        .slice(0, MAX_PROPOSALS);
  const options = DOCUMENT_KIND_GROUPS.map((group) => ({
    group: group.label,
    items: documents
      .filter((document) => group.kinds.includes(document.kind) && !inSlot.has(document.id))
      .map((document) => ({ value: document.id, label: document.name })),
  })).filter((group) => group.items.length > 0);

  return (
    <Stack gap="md">
      <Stack gap={6}>
        <Text size="sm">{short}</Text>
        {note && (
          <Text size="sm" c="dimmed">
            {note}
          </Text>
        )}
        {long && (
          <Disclosure label="Más información" openLabel="Menos información">
            <Text size="sm" c="dimmed">
              {long}
            </Text>
          </Disclosure>
        )}
      </Stack>

      {value.length > 0 && (
        <Stack gap="xs">
          {value.map((id, index) => (
            <AttachedDocument
              key={id}
              id={id}
              document={byId.get(id)}
              newer={byId.get(byId.get(id)?.newerVersionId ?? '')}
              readOnly={readOnly}
              kindChoices={kindChoices}
              canMoveUp={index > 0}
              canMoveDown={index < value.length - 1}
              onMove={(offset) => move(id, offset)}
              onRemove={() => remove(id)}
              onReplace={(newer) => replace(id, newer)}
              onEdit={setEditing}
            />
          ))}
        </Stack>
      )}

      {proposals.length > 0 && !full && (
        <Stack gap="xs">
          <Group gap={6}>
            <IconSparkles size={16} color="var(--mantine-primary-color-filled)" aria-hidden />
            <Text size="sm" fw={600}>
              {value.length > 0 ? 'También encajan' : 'Te proponemos'}
            </Text>
          </Group>
          {proposals.map((document) => (
            <Paper
              key={document.id}
              withBorder
              radius="md"
              px="sm"
              py={6}
              bg="var(--mantine-color-default-hover)"
            >
              <Group wrap="nowrap" gap="sm">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Text size="sm" fw={500} style={{ overflowWrap: 'anywhere' }}>
                    {document.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {DOCUMENT_KIND_LABELS[document.suggestion?.kind ?? document.kind]} ·{' '}
                    {formatIsoDate(documentDate(document))}
                  </Text>
                </div>
                <Button size="xs" variant="light" onClick={() => add([document.id])}>
                  Usar
                </Button>
              </Group>
            </Paper>
          ))}
        </Stack>
      )}

      {!readOnly && (
        <Group align="flex-end" gap="sm">
          <Select
            aria-label="Elegir otro de tus documentos"
            placeholder="Elegir otro de tus documentos"
            data={options}
            value={null}
            onChange={(id) => id && add([id])}
            searchable
            nothingFoundMessage="No hay más documentos"
            disabled={full}
            style={{ flex: 1, minWidth: 200 }}
          />
          <FileButton onChange={uploadFiles} accept={ACCEPT} multiple disabled={full}>
            {(props) => (
              <Button
                {...props}
                variant="default"
                leftSection={<IconUpload size={16} />}
                loading={upload.isPending}
                disabled={full}
              >
                Subir nuevo
              </Button>
            )}
          </FileButton>
        </Group>
      )}
      <DocumentEditModal document={editing} onClose={() => setEditing(null)} />
    </Stack>
  );
}

function AttachedDocument({
  id,
  document,
  newer,
  readOnly,
  kindChoices,
  canMoveUp,
  canMoveDown,
  onMove,
  onRemove,
  onReplace,
  onEdit,
}: {
  id: string;
  document: DocumentDto | undefined;
  newer: DocumentDto | undefined;
  readOnly: boolean;
  kindChoices?: readonly DocumentKind[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
  onReplace: (newer: string) => void;
  onEdit: (document: DocumentDto) => void;
}) {
  const update = useUpdateDocument();
  const name = document?.name ?? 'el documento';
  const hint = document && suggestionHint(document);
  const changeKind = (kind: DocumentKind) =>
    document &&
    update.mutate(
      { id: document.id, input: { kind } },
      {
        onError: (error) =>
          notifications.show({ color: 'red', title: 'No se pudo cambiar', message: error.message }),
      },
    );

  return (
    <Paper withBorder radius="md" px="sm" py="xs">
      <Stack gap={6}>
        <Group wrap="nowrap" gap="sm" align="flex-start">
          <ThemeIcon variant="light" color="gray" radius="md" aria-hidden style={{ flexShrink: 0 }}>
            <IconFileText size={18} />
          </ThemeIcon>
          <div style={{ flex: 1, minWidth: 0 }}>
            {document ? (
              <Anchor
                href={documentFileUrl(id)}
                target="_blank"
                size="sm"
                fw={500}
                underline="hover"
                style={{ overflowWrap: 'anywhere' }}
              >
                {document.name}
              </Anchor>
            ) : (
              <Text size="sm" c="dimmed">
                Documento no disponible
              </Text>
            )}
            {document && (
              <Group gap="xs" mt={2}>
                {kindChoices && (
                  <Select
                    size="xs"
                    aria-label={`Tipo de ${name}`}
                    data={[...new Set([...kindChoices, document.kind])].map((kind) => ({
                      value: kind,
                      label: DOCUMENT_KIND_LABELS[kind],
                    }))}
                    value={document.kind}
                    onChange={(kind) => kind && changeKind(kind as DocumentKind)}
                    allowDeselect={false}
                    readOnly={readOnly}
                    disabled={update.isPending}
                    w={230}
                  />
                )}
                {!kindChoices && (
                  <Text size="xs" c="dimmed">
                    {DOCUMENT_KIND_LABELS[document.kind]}
                    {document.pageCount != null &&
                      ` · ${document.pageCount} ${document.pageCount === 1 ? 'página' : 'páginas'}`}
                  </Text>
                )}
                <DocumentStatusBadge document={document} />
              </Group>
            )}
            {hint && <SuggestionHint document={document} hint={hint} readOnly={readOnly} />}
          </div>
          {!readOnly && (
            <Group gap={0} wrap="nowrap">
              <Menu position="bottom-end">
                <Menu.Target>
                  <ActionIcon variant="subtle" color="gray" aria-label={`Más acciones de ${name}`}>
                    <IconDots size={18} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item
                    leftSection={<IconArrowUp size={16} />}
                    disabled={!canMoveUp}
                    onClick={() => onMove(-1)}
                  >
                    Subir
                  </Menu.Item>
                  <Menu.Item
                    leftSection={<IconArrowDown size={16} />}
                    disabled={!canMoveDown}
                    onClick={() => onMove(1)}
                  >
                    Bajar
                  </Menu.Item>
                  <Menu.Item
                    leftSection={<IconEdit size={16} />}
                    disabled={!document}
                    onClick={() => document && onEdit(document)}
                  >
                    Editar nombre y tipo
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={`Quitar ${name}`}
                onClick={onRemove}
              >
                <IconX size={18} />
              </ActionIcon>
            </Group>
          )}
        </Group>
        {newer && !readOnly && (
          <Paper radius="md" px="sm" py={6} bg="var(--mantine-color-yellow-light)">
            <Group gap="sm" wrap="nowrap">
              <Text size="sm" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                Hay una versión más reciente: «{newer.name}»
              </Text>
              <Button
                size="xs"
                variant="default"
                leftSection={<IconRefresh size={14} />}
                onClick={() => onReplace(newer.id)}
              >
                Usar la nueva
              </Button>
            </Group>
          </Paper>
        )}
      </Stack>
    </Paper>
  );
}
