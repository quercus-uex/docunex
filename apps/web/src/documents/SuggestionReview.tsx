import { DOCUMENT_KIND_LABELS, type DocumentDto } from '@docunex/shared';
import { Anchor, Button, Group, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import { formatIsoDate, todayIso } from '../utils/format';
import {
  documentFileUrl,
  suggestedChanges,
  useAcceptSuggestion,
  useDismissSuggestion,
} from './api';

/** «Creemos que «IMG_2034» es Vida laboral, del 29/09/2026. Proponemos llamarlo «…».» */
export function SuggestionSentence({ document }: { document: DocumentDto }) {
  const changes = suggestedChanges(document);
  const name = <strong>«{document.name}»</strong>;
  if (!changes.kind && !changes.issuedAt && !changes.name && !changes.expiresAt) {
    return <>Los datos de {name} parecen correctos.</>;
  }
  const expiry = changes.expiresAt && (
    <>
      {' '}
      {changes.expiresAt < todayIso() ? 'Caducó el ' : 'Es válido hasta el '}
      <strong>{formatIsoDate(changes.expiresAt)}</strong>.
    </>
  );
  if (!changes.kind && !changes.issuedAt && !changes.name) {
    return (
      <>
        Hemos leído la caducidad de {name}.{expiry}
      </>
    );
  }
  return (
    <>
      {(changes.kind || changes.issuedAt) && (
        <>
          {changes.kind ? (
            <>
              Creemos que {name} es de tipo <strong>{DOCUMENT_KIND_LABELS[changes.kind]}</strong>
            </>
          ) : (
            <>Creemos que {name} es</>
          )}
          {changes.issuedAt && (
            <>
              {changes.kind ? ',' : ''} del <strong>{formatIsoDate(changes.issuedAt)}</strong>
            </>
          )}
          .
        </>
      )}
      {changes.name && (
        <>
          {changes.kind || changes.issuedAt ? (
            ' Proponemos llamarlo '
          ) : (
            <>Proponemos cambiar el nombre de {name} por </>
          )}
          <strong>«{changes.name}»</strong>.
        </>
      )}
      {expiry}
    </>
  );
}

/** Propuestas que se muestran antes de «Ver las otras N». */
const VISIBLE_SUGGESTIONS = 3;

/**
 * Panel «Revisa N documentos»: DocUNEx propone el tipo, el nombre o la fecha tras leer cada documento
 * y el usuario decide; nada se cambia sin su permiso.
 */
export function SuggestionReview({
  documents,
  onEdit,
}: {
  documents: DocumentDto[];
  onEdit: (document: DocumentDto) => void;
}) {
  const accept = useAcceptSuggestion();
  const [applyingAll, setApplyingAll] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (documents.length === 0) return null;
  const visible = showAll ? documents : documents.slice(0, VISIBLE_SUGGESTIONS);
  const hidden = documents.length - visible.length;

  const applyAll = async () => {
    setApplyingAll(true);
    let applied = 0;
    try {
      for (const document of documents) {
        await accept.mutateAsync(document);
        applied += 1;
      }
      notifications.show({
        color: 'green',
        message: applied === 1 ? 'Sugerencia aplicada' : `${applied} sugerencias aplicadas`,
      });
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'No se pudieron aplicar todas',
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setApplyingAll(false);
    }
  };

  return (
    <Paper
      id="revisar"
      withBorder
      p={{ base: 'md', sm: 'lg' }}
      bg="var(--mantine-primary-color-light)"
      style={{ scrollMarginTop: 'calc(var(--app-shell-header-height, 0px) + 1rem)' }}
    >
      <Stack gap="md">
        <Group justify="space-between" align="flex-start" gap="sm">
          <Group gap="sm" wrap="nowrap" align="flex-start">
            <ThemeIcon variant="light" size="lg" radius="xl" aria-hidden>
              <IconSparkles size={20} />
            </ThemeIcon>
            <div>
              <Title order={3} fz="h4">
                {documents.length === 1
                  ? 'Revisa 1 documento'
                  : `Revisa ${documents.length} documentos`}
              </Title>
              <Text size="sm" c="dimmed">
                Hemos leído su contenido y te proponemos estos datos. No cambiamos nada sin tu
                permiso.
              </Text>
            </div>
          </Group>
          {documents.length > 1 && (
            <Button
              variant="light"
              leftSection={<IconCheck size={16} />}
              loading={applyingAll}
              onClick={() => void applyAll()}
            >
              Aplicar todas
            </Button>
          )}
        </Group>
        <Stack gap="xs">
          {visible.map((document) => (
            <SuggestionCard
              key={document.id}
              document={document}
              onEdit={() => onEdit(document)}
              disabled={applyingAll}
            />
          ))}
          {hidden > 0 && (
            <Button
              variant="subtle"
              onClick={() => setShowAll(true)}
              style={{ alignSelf: 'flex-start' }}
            >
              {hidden === 1 ? 'Ver la otra propuesta' : `Ver las otras ${hidden} propuestas`}
            </Button>
          )}
        </Stack>
      </Stack>
    </Paper>
  );
}

function SuggestionCard({
  document,
  onEdit,
  disabled,
}: {
  document: DocumentDto;
  onEdit: () => void;
  disabled: boolean;
}) {
  const accept = useAcceptSuggestion();
  const dismiss = useDismissSuggestion();
  const onError = (error: Error) =>
    notifications.show({ color: 'red', title: 'No se pudo guardar', message: error.message });
  return (
    <Paper withBorder p="sm">
      <Group justify="space-between" gap="sm">
        <Stack gap={2} style={{ flex: '1 1 18rem', minWidth: 0 }}>
          <Text style={{ overflowWrap: 'anywhere' }}>
            <SuggestionSentence document={document} />
          </Text>
          {document.status === 'ready' && (
            <Anchor href={documentFileUrl(document.id)} target="_blank" size="sm">
              Ver el documento
            </Anchor>
          )}
        </Stack>
        <Group gap="xs">
          <Button
            size="sm"
            loading={accept.isPending}
            disabled={disabled || dismiss.isPending}
            onClick={() => accept.mutate(document, { onError })}
          >
            Aplicar
          </Button>
          <Button size="sm" variant="default" disabled={disabled} onClick={onEdit}>
            Editar
          </Button>
          <Button
            size="sm"
            variant="subtle"
            color="gray"
            loading={dismiss.isPending}
            disabled={disabled || accept.isPending}
            onClick={() => dismiss.mutate(document.id, { onError })}
          >
            Descartar
          </Button>
        </Group>
      </Group>
    </Paper>
  );
}
