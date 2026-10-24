import {
  CONTRACT_SLOT_INFO,
  type ContractSlot,
  cvSectionHeading,
  DOCUMENT_KIND_GROUPS,
  DOCUMENT_KIND_LABELS,
  type DocumentDto,
  PROCEDURE_KIND_INFO,
  type ProcedureKind,
} from '@docunex/shared';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Checkbox,
  Chip,
  Group,
  Loader,
  Menu,
  Modal,
  Paper,
  Popover,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconDots,
  IconEdit,
  IconExternalLink,
  IconFile,
  IconFileText,
  IconInfoCircle,
  IconRefresh,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { formatIsoDate } from '../utils/format';
import {
  documentFileUrl,
  useDeleteDocument,
  useDocuments,
  useDocumentUsages,
  useReprocessDocument,
} from './api';
import { DocumentEditModal } from './DocumentEditModal';
import { DocumentStatusBadge } from './DocumentStatusBadge';
import { ExpiredBadge } from './ExpiredBadge';
import { documentsToReview } from './kinds';
import { SuggestionReview } from './SuggestionReview';
import { UploadDropzone } from './UploadDropzone';

/** Valor del chip «Todos» en el filtro por grupo de tipos. */
const ALL = 'all';

export function DocumentsPage() {
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 300);
  const [group, setGroup] = useState(ALL);
  const [unused, setUnused] = useState(false);
  // Todos los documentos: para el panel de revisión, los contadores y las versiones.
  const { data: all = [] } = useDocuments();
  const {
    data: documents,
    isPending,
    error,
  } = useDocuments({ q: q || undefined, unused: unused || undefined });
  const [editing, setEditing] = useState<DocumentDto | null>(null);
  const [deleting, setDeleting] = useState<DocumentDto | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const { hash } = useLocation();

  const groupKinds = DOCUMENT_KIND_GROUPS.find((item) => item.label === group)?.kinds;
  const shown = (documents ?? []).filter(
    (document) => !groupKinds || groupKinds.includes(document.kind),
  );
  const filtered = q !== '' || group !== ALL || unused;
  const toReview = documentsToReview(all);
  const byId = new Map(all.map((document) => [document.id, document]));
  const hasAuthentic = all.some(
    (document) => document.authenticity === 'signature' || document.authenticity === 'code',
  );

  // Desde la notificación de sugerencias se llega con `#revisar`.
  const reviewReady = toReview.length > 0;
  useEffect(() => {
    if (hash === '#revisar' && reviewReady) {
      window.document.getElementById('revisar')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [hash, reviewReady]);

  // Lleva a otro documento de la lista (p. ej., la versión más reciente) y lo resalta.
  const showDocument = (id: string) => {
    setSearch('');
    setGroup(ALL);
    setUnused(false);
    setHighlight(id);
  };
  useEffect(() => {
    if (!highlight) return;
    const element = window.document.getElementById(`documento-${highlight}`);
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => setHighlight(null), 3000);
    return () => window.clearTimeout(timer);
  }, [highlight, shown.length]);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>Documentos</Title>
        <Text c="dimmed" maw={760}>
          Súbelos una sola vez y reutilízalos en tus méritos y en todos tus trámites. Cada uno se
          convierte a PDF.
        </Text>
      </Stack>

      <UploadDropzone />

      <SuggestionReview documents={toReview} onEdit={setEditing} />

      {/* Sin documentos, buscar y filtrar no sirven de nada. */}
      {all.length > 0 && (
        <Stack gap="sm">
          <Group gap="sm">
            <TextInput
              placeholder="Buscar por nombre"
              leftSection={<IconSearch size={16} />}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              w={{ base: '100%', xs: 320 }}
              aria-label="Buscar documentos por nombre"
            />
            <Checkbox
              label="Solo sin uso"
              checked={unused}
              onChange={(event) => setUnused(event.currentTarget.checked)}
            />
          </Group>
          <Chip.Group value={group} onChange={(value) => setGroup(value)}>
            <Group gap="xs" role="group" aria-label="Filtrar por tipo de documento">
              <Chip value={ALL} variant="light">
                Todos ({all.length})
              </Chip>
              {DOCUMENT_KIND_GROUPS.map((item) => {
                const count = all.filter((document) => item.kinds.includes(document.kind)).length;
                // Solo los tipos que tiene (y el elegido, para poder quitarlo).
                if (count === 0 && group !== item.label) return null;
                return (
                  <Chip key={item.label} value={item.label} variant="light">
                    {item.label} ({count})
                  </Chip>
                );
              })}
            </Group>
          </Chip.Group>
        </Stack>
      )}

      {error && (
        <Alert color="red" title="No se pudieron cargar los documentos">
          {error.message}
        </Alert>
      )}
      {isPending ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : shown.length > 0 ? (
        <Stack gap="xs" component="ul" p={0} m={0} style={{ listStyle: 'none' }}>
          {shown.map((document) => (
            <DocumentItem
              key={document.id}
              document={document}
              newer={document.newerVersionId ? byId.get(document.newerVersionId) : undefined}
              highlighted={highlight === document.id}
              onEdit={() => setEditing(document)}
              onDelete={() => setDeleting(document)}
              onShowDocument={showDocument}
            />
          ))}
        </Stack>
      ) : (
        <Text c="dimmed" py="lg">
          {filtered
            ? 'Ningún documento coincide con el filtro.'
            : 'Todavía no has subido documentos. Empieza por tu DNI, tu título y tu vida laboral.'}
        </Text>
      )}

      {hasAuthentic && (
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <IconInfoCircle
            size={18}
            style={{ flexShrink: 0, marginTop: 2 }}
            color="var(--mantine-color-dimmed)"
            aria-hidden
          />
          <Text size="sm" c="dimmed" maw={900}>
            Los documentos con «Firma electrónica» o «Con CSV» son originales electrónicos. En la
            formalización del contrato se entregan tal cual. En la solicitud de plaza se combinan en
            un único PDF: la firma incrustada deja de poder verificarse, pero el código de
            verificación (CSV) impreso se conserva.
          </Text>
        </Group>
      )}

      <DocumentEditModal document={editing} onClose={() => setEditing(null)} />
      <DeleteDocumentModal document={deleting} onClose={() => setDeleting(null)} />
    </Stack>
  );
}

function DocumentItem({
  document,
  newer,
  highlighted,
  onEdit,
  onDelete,
  onShowDocument,
}: {
  document: DocumentDto;
  newer: DocumentDto | undefined;
  highlighted: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onShowDocument: (id: string) => void;
}) {
  const reprocess = useReprocessDocument();
  const ready = document.status === 'ready';
  const inUse =
    document.usage.merits > 0 || document.usage.procedures > 0 || document.usage.idDocument;

  return (
    <Paper
      component="li"
      id={`documento-${document.id}`}
      tabIndex={-1}
      withBorder
      p="sm"
      style={{
        outline: highlighted ? '3px solid var(--mantine-primary-color-filled)' : undefined,
        transition: 'outline-color 300ms',
      }}
    >
      <Group wrap="nowrap" align="flex-start" gap="sm">
        <IconFileText
          size={24}
          stroke={1.5}
          style={{ flexShrink: 0, marginTop: 2 }}
          color="var(--mantine-color-dimmed)"
          aria-hidden
        />
        <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
          {ready ? (
            <Anchor
              href={documentFileUrl(document.id)}
              target="_blank"
              fw={600}
              style={{ overflowWrap: 'anywhere' }}
            >
              {document.name}
            </Anchor>
          ) : (
            <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
              {document.name}
            </Text>
          )}
          <Group gap="xs">
            <Badge variant="light" color="gray" size="md" tt="none">
              {DOCUMENT_KIND_LABELS[document.kind]}
            </Badge>
            <DocumentStatusBadge document={document} hideReady />
            <ExpiredBadge document={document} />
            {document.newerVersionId && (
              <Badge variant="light" color="orange" size="md" tt="none">
                Versión anterior
              </Badge>
            )}
            {document.issuedAt && (
              <Text size="sm" c="dimmed">
                {formatIsoDate(document.issuedAt)}
              </Text>
            )}
            <UsageLink document={document} />
          </Group>
          {document.newerVersionId && (
            <Text size="sm" c="dimmed">
              Hay una versión más reciente
              {newer ? (
                <>
                  :{' '}
                  <Anchor
                    component="button"
                    type="button"
                    size="sm"
                    onClick={() => onShowDocument(newer.id)}
                  >
                    «{newer.name}»
                  </Anchor>
                </>
              ) : null}
              .{!inUse && ' Si ya no la necesitas, puedes eliminar esta.'}
            </Text>
          )}
          {document.status === 'error' && document.errorMessage && (
            <Text size="sm" c="red">
              {document.errorMessage}
            </Text>
          )}
        </Stack>
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <ActionIcon variant="subtle" color="gray" aria-label={`Acciones de ${document.name}`}>
              <IconDots size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              component="a"
              href={documentFileUrl(document.id)}
              target="_blank"
              leftSection={<IconExternalLink size={16} />}
              disabled={!ready}
            >
              Ver PDF
            </Menu.Item>
            <Menu.Item
              component="a"
              href={documentFileUrl(document.id, 'original')}
              target="_blank"
              leftSection={<IconFile size={16} />}
            >
              Ver original
            </Menu.Item>
            <Menu.Item leftSection={<IconEdit size={16} />} onClick={onEdit}>
              Editar y ver detalles
            </Menu.Item>
            {document.status === 'error' && (
              <Menu.Item
                leftSection={<IconRefresh size={16} />}
                onClick={() => reprocess.mutate(document.id)}
              >
                Reprocesar
              </Menu.Item>
            )}
            <Menu.Divider />
            <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={onDelete}>
              Eliminar
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
    </Paper>
  );
}

/** Dónde se usa el documento, con el detalle en un desplegable. */
function UsageLink({ document }: { document: DocumentDto }) {
  const [opened, setOpened] = useState(false);
  const { merits, procedures, idDocument } = document.usage;
  if (merits === 0 && procedures === 0) {
    return (
      <Text size="sm" c="dimmed">
        {idDocument ? 'Copia del DNI del perfil' : 'Sin usar'}
      </Text>
    );
  }
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" withArrow shadow="md">
      <Popover.Target>
        <Anchor component="button" type="button" size="sm" onClick={() => setOpened((o) => !o)}>
          {'Se usa en '}
          {[
            merits > 0 && (merits === 1 ? '1 mérito' : `${merits} méritos`),
            procedures > 0 && (procedures === 1 ? '1 trámite' : `${procedures} trámites`),
            idDocument && 'el perfil',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Anchor>
      </Popover.Target>
      <Popover.Dropdown maw={420}>
        <UsageList id={document.id} enabled={opened} />
      </Popover.Dropdown>
    </Popover>
  );
}

/** Hueco del trámite en el que se aporta un documento. */
function slotTitle(kind: ProcedureKind, slot: string): string {
  if (kind === 'pci_application') return 'Documento de requisitos (bloque 5)';
  return CONTRACT_SLOT_INFO[slot as ContractSlot]?.title ?? slot;
}

function UsageList({ id, enabled }: { id: string; enabled: boolean }) {
  const { data, isPending } = useDocumentUsages(id, enabled);
  if (isPending) return <Loader size="sm" />;
  return (
    <Stack gap={6}>
      {data?.merits.map((merit) => (
        <div key={merit.id}>
          <Anchor component={Link} to={`/meritos/${merit.id}`} size="sm">
            {merit.summary}
          </Anchor>
          <Text size="xs" c="dimmed">
            {cvSectionHeading(merit.cvSection)}
          </Text>
        </div>
      ))}
      {data?.procedures.map((procedure) => (
        <div key={`${procedure.id}-${procedure.slot}`}>
          <Anchor component={Link} to={`/tramites/${procedure.id}`} size="sm">
            {PROCEDURE_KIND_INFO[procedure.kind].label} · {procedure.positionCode}
          </Anchor>
          <Text size="xs" c="dimmed">
            {slotTitle(procedure.kind, procedure.slot)}
          </Text>
        </div>
      ))}
      {data?.idDocument && <Text size="sm">Copia del DNI del perfil</Text>}
    </Stack>
  );
}

function DeleteDocumentModal({
  document,
  onClose,
}: {
  document: DocumentDto | null;
  onClose: () => void;
}) {
  const remove = useDeleteDocument();
  const merits = document?.usage.merits ?? 0;
  const procedures = document?.usage.procedures ?? 0;
  const inUse = merits > 0 || procedures > 0;
  return (
    <Modal opened={document !== null} onClose={onClose} title="Eliminar documento">
      <Stack>
        {inUse ? (
          <Alert color="yellow" variant="light">
            «{document?.name}» se usa en{' '}
            {[
              merits > 0 && (merits === 1 ? 'un mérito' : `${merits} méritos`),
              procedures > 0 && (procedures === 1 ? 'un trámite' : `${procedures} trámites`),
            ]
              .filter(Boolean)
              .join(' y ')}
            . Quítalo de ahí antes de eliminarlo.
          </Alert>
        ) : (
          <Text>
            ¿Seguro que quieres eliminar «{document?.name}»? Se borrarán el fichero original y su
            versión PDF.
            {document?.usage.idDocument && ' Es la copia del DNI de tu perfil: se quitará de él.'}
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            color="red"
            loading={remove.isPending}
            disabled={inUse}
            onClick={() =>
              document &&
              remove.mutate(document.id, {
                onSuccess: () => {
                  notifications.show({ color: 'green', message: 'Documento eliminado' });
                  onClose();
                },
                onError: (error) =>
                  notifications.show({
                    color: 'red',
                    title: 'No se pudo eliminar',
                    message: error.message,
                  }),
              })
            }
          >
            Eliminar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
