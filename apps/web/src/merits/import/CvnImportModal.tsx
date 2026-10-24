import {
  CV_SECTION_CODES,
  type CvSectionCode,
  cvSectionHeading,
  getMeritType,
  type MeritImportDto,
  type MeritProposal,
} from '@docunex/shared';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Checkbox,
  Collapse,
  Group,
  List,
  Modal,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { Dropzone } from '@mantine/dropzone';
import { notifications } from '@mantine/notifications';
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconFileImport,
  IconUpload,
  IconX,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAddMerits, useImportCvn } from './api';
import {
  clearPendingImport,
  hasPendingImport,
  type MeritPrefill,
  type PendingImport,
  startPendingImport,
  usePendingImport,
} from './importSession';

const ACCEPT = {
  'application/pdf': ['.pdf'],
  'application/xml': ['.xml'],
  'text/xml': ['.xml'],
};

/**
 * Importación del CVN en tres pasos, uno por pantalla: subir el fichero, elegir los méritos
 * propuestos y completar los que tienen datos pendientes.
 */
export function CvnImportModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [result, setResult] = useState<MeritImportDto | null>(null);
  const pending = usePendingImport();

  const close = () => {
    setResult(null);
    onClose();
  };

  return (
    <Modal opened={opened} onClose={close} title="Importar desde el CVN" size="xl">
      {result ? (
        <ReviewStep
          result={result}
          onDone={(added) => {
            setResult(null);
            if (added > 0) {
              notifications.show({
                color: 'green',
                message: added === 1 ? 'Mérito añadido' : `${added} méritos añadidos`,
              });
            }
            if (!hasPendingImport()) onClose();
          }}
        />
      ) : pending ? (
        <CompleteStep pending={pending} onClose={close} />
      ) : (
        <UploadStep onRead={setResult} />
      )}
    </Modal>
  );
}

// --- 1. Subir el CVN --------------------------------------------------------------------------

function UploadStep({ onRead }: { onRead: (result: MeritImportDto) => void }) {
  const read = useImportCvn();
  const [help, setHelp] = useState(false);
  const [rejected, setRejected] = useState(false);

  return (
    <Stack>
      <Text>
        Sube el PDF de tu currículum normalizado (CVN). Te propondremos tus publicaciones,
        proyectos, estancias y demás méritos para que elijas cuáles añadir. No se guarda nada hasta
        que lo confirmes.
      </Text>
      <Dropzone
        onDrop={([file]) => {
          setRejected(false);
          if (file) read.mutate(file, { onSuccess: onRead });
        }}
        onReject={() => setRejected(true)}
        accept={ACCEPT}
        maxFiles={1}
        multiple={false}
        loading={read.isPending}
      >
        <Group justify="center" gap="lg" mih={110} style={{ pointerEvents: 'none' }}>
          <Dropzone.Accept>
            <IconUpload size={40} stroke={1.5} />
          </Dropzone.Accept>
          <Dropzone.Reject>
            <IconX size={40} stroke={1.5} />
          </Dropzone.Reject>
          <Dropzone.Idle>
            <IconFileImport size={40} stroke={1.5} />
          </Dropzone.Idle>
          <Stack gap={4}>
            <Text size="lg">Arrastra aquí tu CVN o haz clic para elegirlo</Text>
            <Text size="sm" c="dimmed">
              El PDF que genera la web de la FECYT, o su fichero XML.
            </Text>
          </Stack>
        </Group>
      </Dropzone>
      {rejected && (
        <Alert color="red" title="Ese fichero no sirve">
          Sube un solo fichero: el PDF del CVN o su XML.
        </Alert>
      )}
      {read.error && (
        <Alert color="red" title="No se pudo leer el CVN">
          {read.error.message}
        </Alert>
      )}
      <div>
        <Anchor component="button" type="button" size="sm" onClick={() => setHelp((h) => !h)}>
          ¿Cómo consigo el PDF de mi CVN?
        </Anchor>
        <Collapse expanded={help}>
          <List type="ordered" size="sm" spacing={4} pt="xs">
            <List.Item>
              Entra en{' '}
              <Anchor href="https://cvn.fecyt.es/" target="_blank" rel="noreferrer" size="sm">
                cvn.fecyt.es
              </Anchor>{' '}
              con tu usuario del editor CVN.
            </List.Item>
            <List.Item>
              Pulsa «Generar CVN», elige el formato PDF y el idioma, y descarga el fichero.
            </List.Item>
            <List.Item>Súbelo aquí tal cual, sin imprimirlo ni escanearlo.</List.Item>
          </List>
          <Text size="sm" c="dimmed" pt="xs">
            Ese PDF lleva dentro los datos del CVN, que son los que leemos. Si tu universidad te da
            el CVN desde su portal de investigación, también sirve si es el PDF con el sello de la
            FECYT o el fichero XML.
          </Text>
        </Collapse>
      </div>
    </Stack>
  );
}

// --- 2. Elegir los méritos --------------------------------------------------------------------

const sectionOrder = new Map<CvSectionCode, number>(
  CV_SECTION_CODES.map((code, index) => [code, index]),
);

function groupBySection(proposals: MeritProposal[]): [CvSectionCode, MeritProposal[]][] {
  const groups = new Map<CvSectionCode, MeritProposal[]>();
  for (const proposal of proposals) {
    groups.set(proposal.cvSection, [...(groups.get(proposal.cvSection) ?? []), proposal]);
  }
  return [...groups].sort(([a], [b]) => sectionOrder.get(a)! - sectionOrder.get(b)!);
}

function isReady(proposal: MeritProposal): boolean {
  return proposal.missing.length === 0;
}

function ReviewStep({
  result,
  onDone,
}: {
  result: MeritImportDto;
  onDone: (added: number) => void;
}) {
  const add = useAddMerits();
  const [selected, setSelected] = useState(
    () =>
      new Set(
        result.proposals
          .filter((p) => isReady(p) && !p.duplicateOf)
          .map((proposal) => proposal.key),
      ),
  );
  const chosen = result.proposals.filter((proposal) => selected.has(proposal.key));
  const ready = chosen.filter(isReady);
  const incomplete = chosen.filter((proposal) => !isReady(proposal));

  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const submit = () => {
    const finish = () => {
      startPendingImport(incomplete);
      onDone(ready.length);
    };
    if (ready.length === 0) return finish();
    add.mutate(
      {
        merits: ready.map((proposal) => ({
          type: proposal.type,
          data: proposal.data,
          notes: null,
          documentIds: [],
        })),
      },
      { onSuccess: finish },
    );
  };

  if (result.proposals.length === 0) {
    return (
      <Stack>
        <Alert color="yellow" title="No hemos encontrado méritos que importar">
          El CVN no tiene publicaciones, proyectos ni otros apartados que se puedan pasar a los
          méritos del currículum de la plaza.
        </Alert>
        <SkippedNote skipped={result.skipped} />
      </Stack>
    );
  }

  return (
    <Stack>
      <Text>
        Hemos encontrado {count(result.proposals.length, 'mérito', 'méritos')} en tu CVN. Marca los
        que quieras añadir.
      </Text>
      {groupBySection(result.proposals).map(([section, proposals]) => (
        <Stack key={section} gap={6}>
          <Title order={5}>{cvSectionHeading(section)}</Title>
          {proposals.map((proposal) => (
            <ProposalRow
              key={proposal.key}
              proposal={proposal}
              checked={selected.has(proposal.key)}
              onToggle={() => toggle(proposal.key)}
            />
          ))}
        </Stack>
      ))}
      <SkippedNote skipped={result.skipped} />
      {add.error && (
        <Alert color="red" title="No se pudieron añadir">
          {add.error.message}
        </Alert>
      )}
      <Box
        pos="sticky"
        bottom={0}
        py="sm"
        bg="var(--mantine-color-body)"
        style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
      >
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm" c="dimmed">
            {incomplete.length === 1 &&
              'Uno de los elegidos necesita datos: lo completarás después.'}
            {incomplete.length > 1 &&
              `${incomplete.length} de los elegidos necesitan datos: los completarás después.`}
          </Text>
          <Button
            onClick={submit}
            loading={add.isPending}
            disabled={chosen.length === 0}
            style={{ flexShrink: 0 }}
          >
            {ready.length > 0
              ? `Añadir ${count(ready.length, 'mérito', 'méritos')}`
              : incomplete.length > 0
                ? `Completar ${count(incomplete.length, 'mérito', 'méritos')}`
                : 'Añadir méritos'}
          </Button>
        </Group>
      </Box>
    </Stack>
  );
}

function ProposalRow({
  proposal,
  checked,
  onToggle,
}: {
  proposal: MeritProposal;
  checked: boolean;
  onToggle: () => void;
}) {
  const [open, setOpen] = useState(false);
  const def = getMeritType(proposal.type);
  const meta = [proposal.year, def.label].filter(Boolean).join(' · ');

  return (
    <Paper withBorder px="sm" py={6}>
      <Group wrap="nowrap" gap="xs" align="flex-start">
        <Checkbox
          checked={checked}
          onChange={onToggle}
          style={{ flex: 1, minWidth: 0 }}
          styles={{ body: { minWidth: 0 }, labelWrapper: { minWidth: 0, flex: 1 } }}
          label={
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Text fw={500} size="sm" truncate="end" title={proposal.title}>
                {proposal.title}
              </Text>
              <Group gap={6}>
                <Text size="xs" c="dimmed">
                  {meta}
                </Text>
                {proposal.duplicateOf && (
                  <Badge size="sm" color="gray" variant="light">
                    Ya lo tienes
                  </Badge>
                )}
                {proposal.missing.length > 0 && (
                  <Badge size="sm" color="yellow" variant="light" tt="none">
                    Falta: {missingText(proposal)}
                  </Badge>
                )}
              </Group>
            </Stack>
          }
        />
        {proposal.details.length > 0 && (
          <ActionIcon
            variant="subtle"
            color="gray"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? 'Ocultar detalles' : 'Ver detalles'}
            aria-expanded={open}
          >
            {open ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
          </ActionIcon>
        )}
      </Group>
      <Collapse expanded={open}>
        <Stack gap={2} pl={32} pt={4} pb={2}>
          {proposal.details.map((line) => (
            <Text key={line} size="xs" c="dimmed">
              {line}
            </Text>
          ))}
        </Stack>
      </Collapse>
    </Paper>
  );
}

function missingText(proposal: MeritProposal): string {
  const labels = proposal.missing.map((field) => field.label.toLowerCase());
  return labels.length <= 2
    ? labels.join(' y ')
    : `${labels.slice(0, 2).join(', ')} y ${labels.length - 2} más`;
}

function SkippedNote({ skipped }: { skipped: MeritImportDto['skipped'] }) {
  const [open, setOpen] = useState(false);
  const total = skipped.reduce((sum, item) => sum + item.count, 0);
  if (total === 0) return null;
  return (
    <div>
      <Anchor
        component="button"
        type="button"
        size="sm"
        c="dimmed"
        onClick={() => setOpen((o) => !o)}
      >
        {total === 1
          ? 'Hay 1 entrada del CVN que no se importa'
          : `Hay ${total} entradas del CVN que no se importan`}
      </Anchor>
      <Collapse expanded={open}>
        <List size="sm" spacing={2} pt={4} c="dimmed">
          {skipped.map((item) => (
            <List.Item key={item.reason}>
              {item.reason}: {item.count}
            </List.Item>
          ))}
        </List>
      </Collapse>
    </div>
  );
}

// --- 3. Completar los que tienen datos pendientes ---------------------------------------------

function CompleteStep({ pending, onClose }: { pending: PendingImport; onClose: () => void }) {
  const navigate = useNavigate();
  const remaining = pending.proposals.filter((p) => !pending.done.includes(p.key)).length;

  const finish = () => {
    clearPendingImport();
    onClose();
  };

  return (
    <Stack>
      <Text>
        {remaining === 0
          ? 'Ya has completado todos los méritos del CVN.'
          : `Faltan datos en ${count(remaining, 'mérito', 'méritos')}. Ábrelos uno a uno, completa lo que falta y guárdalos.`}
      </Text>
      {pending.proposals.map((proposal) => {
        const done = pending.done.includes(proposal.key);
        const state: MeritPrefill = {
          prefill: { importKey: proposal.key, data: proposal.data },
        };
        return (
          <Paper key={proposal.key} withBorder px="sm" py={6}>
            <Group wrap="nowrap" justify="space-between">
              <Stack gap={2} style={{ minWidth: 0 }}>
                <Text fw={500} size="sm" truncate="end" title={proposal.title}>
                  {proposal.title}
                </Text>
                <Text size="xs" c="dimmed">
                  {done
                    ? getMeritType(proposal.type).label
                    : `${getMeritType(proposal.type).label} · Falta: ${missingText(proposal)}`}
                </Text>
              </Stack>
              {done ? (
                <ThemeIcon color="green" variant="light" radius="xl" aria-label="Añadido">
                  <IconCheck size={16} />
                </ThemeIcon>
              ) : (
                <Button
                  variant="light"
                  size="xs"
                  style={{ flexShrink: 0 }}
                  onClick={() => {
                    onClose();
                    void navigate(`/meritos/nuevo?tipo=${proposal.type}`, { state });
                  }}
                >
                  Completar
                </Button>
              )}
            </Group>
          </Paper>
        );
      })}
      <Group justify="flex-end">
        <Button variant={remaining === 0 ? 'filled' : 'default'} onClick={finish}>
          {remaining === 0 ? 'Terminar' : 'Dejar el resto'}
        </Button>
      </Group>
    </Stack>
  );
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
