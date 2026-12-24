import {
  CONTRACT_FORM_INFO,
  CONTRACT_SLOT_INFO,
  CONTRACT_SLOTS,
  type ContractSlot,
  contractContext,
  contractRequirements,
  type DocumentDto,
  EMPTY_PROFILE_DATA,
  type ProcedureDtoOf,
  slotCandidates,
} from '@docunex/shared';
import {
  Anchor,
  Button,
  Center,
  Group,
  List,
  Loader,
  Paper,
  Popover,
  Progress,
  Stack,
  Text,
  ThemeIcon,
} from '@mantine/core';
import { IconSparkles, IconWand } from '@tabler/icons-react';
import { useState } from 'react';
import { useDocuments } from '../../documents/api';
import { useProfile } from '../../profile/api';
import { ChecklistRow } from '../checklist/ChecklistRow';
import { SlotPanel } from '../checklist/SlotPanel';
import { type SlotUpdate, useSlotDocuments } from '../checklist/useSlotDocuments';
import type { StepProps } from '../kinds';
import { SaveIndicator } from '../SaveIndicator';
import { Disclosure, type ItemStatus, StepFooter, StepIntro } from '../ui';

type ContractProcedure = ProcedureDtoOf<'contract_formalization'>;

const ORIGINAL_NOTE =
  'Tiene que ser el documento electrónico original (el PDF descargado de la sede electrónica) o una copia auténtica, no una foto ni un escaneo.';

/** ② Documentos que hay que aportar según la situación, como lista de comprobación. */
export function ContractDocumentsStep({
  procedure,
  locked,
  onBack,
  onNext,
  goTo,
  focus,
}: StepProps<ContractProcedure>) {
  const { data: profile, isPending } = useProfile();
  const { data: documents = [], isPending: loadingDocuments } = useDocuments();
  const { slots, setSlot, addMany, used, state } = useSlotDocuments(procedure);
  const [expanded, setExpanded] = useState<string | null>(focus);

  if (isPending || loadingDocuments) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }

  const requirements = contractRequirements(
    contractContext({ data: procedure.data, profile: profile ?? EMPTY_PROFILE_DATA }),
  );
  const slotRequirements = requirements.flatMap((requirement) =>
    requirement.type === 'document' ? [requirement] : [],
  );
  const forms = requirements.flatMap((requirement) =>
    requirement.type === 'form' ? [requirement.form] : [],
  );
  const required = slotRequirements.filter((requirement) => requirement.required);
  const optional = slotRequirements.filter((requirement) => !requirement.required);
  const applicable = new Set(slotRequirements.map((requirement) => requirement.slot));
  const filled = (slot: ContractSlot) => (slots[slot]?.length ?? 0) > 0;
  // Documentos aportados en huecos que ya no aplican (p. ej. tras cambiar la situación).
  const leftovers = CONTRACT_SLOTS.filter((slot) => !applicable.has(slot) && filled(slot));
  const ready = required.filter((requirement) => filled(requirement.slot)).length;

  // Un documento propuesto por cada hueco obligatorio vacío, sin repetir documentos.
  const proposed = new Set(used);
  const proposals = new Map<ContractSlot, DocumentDto>();
  if (!locked) {
    for (const { slot } of required) {
      if (filled(slot)) continue;
      const [candidate] = slotCandidates(documents, CONTRACT_SLOT_INFO[slot].kinds, proposed);
      if (!candidate) continue;
      proposed.add(candidate.id);
      proposals.set(slot, candidate);
    }
  }

  const row = (slot: ContractSlot, isRequired: boolean) => (
    <SlotRow
      key={slot}
      procedure={procedure}
      slot={slot}
      required={isRequired}
      value={slots[slot] ?? []}
      onChange={(update) => setSlot(slot, update)}
      documents={documents}
      exclude={used}
      proposal={proposals.get(slot)}
      locked={locked}
      expanded={expanded === slot}
      onToggle={() => setExpanded((current) => (current === slot ? null : slot))}
    />
  );

  return (
    <Stack gap="lg">
      <StepIntro>
        Lo que ya tengas en Documentos se puede usar aquí; lo nuevo que subas se guarda también allí
        para la próxima vez.
      </StepIntro>

      <Paper withBorder radius="lg" p="md">
        <Stack gap={8}>
          <Group justify="space-between" gap="xs">
            <Text fw={600}>
              {ready === required.length
                ? 'Tienes todos los documentos obligatorios'
                : `${ready} de ${required.length} obligatorios listos`}
            </Text>
            {!locked && <SaveIndicator state={state} />}
          </Group>
          <Progress
            value={required.length > 0 ? (ready / required.length) * 100 : 100}
            color={ready === required.length ? 'green' : undefined}
            aria-label="Documentos obligatorios listos"
          />
        </Stack>
      </Paper>

      {proposals.size > 0 && (
        <Paper radius="lg" p="md" bg="var(--mantine-primary-color-light)">
          <Group justify="space-between" gap="sm">
            <Group gap="sm" wrap="nowrap" style={{ flex: 1, minWidth: 220 }}>
              <IconSparkles size={22} color="var(--mantine-primary-color-filled)" aria-hidden />
              <Text size="sm">
                {proposals.size === 1
                  ? 'Hemos encontrado entre tus documentos uno que encaja.'
                  : `Hemos encontrado entre tus documentos ${proposals.size} que encajan.`}{' '}
                Revisa la propuesta en cada fila o úsalos todos.
              </Text>
            </Group>
            <Button
              onClick={() =>
                addMany([...proposals].map(([slot, document]) => ({ slot, id: document.id })))
              }
            >
              {proposals.size === 1
                ? 'Usar el documento propuesto'
                : `Usar los ${proposals.size} documentos propuestos`}
            </Button>
          </Group>
        </Paper>
      )}

      <Stack gap="xs">{required.map(({ slot }) => row(slot, true))}</Stack>

      <Paper withBorder radius="lg" px="md" py="sm">
        <Group wrap="nowrap" gap="sm">
          <ThemeIcon variant="light" color="teal" radius="xl" size={32} aria-hidden>
            <IconWand size={18} />
          </ThemeIcon>
          <Text size="sm" style={{ flex: 1 }}>
            {forms.length} impresos se rellenan automáticamente con tus datos.
          </Text>
          <Popover width={320} position="bottom-end" withArrow shadow="md">
            <Popover.Target>
              <Button variant="subtle" size="xs">
                Ver
              </Button>
            </Popover.Target>
            <Popover.Dropdown>
              <Stack gap="sm">
                <List size="sm" spacing={4}>
                  {forms.map((form) => (
                    <List.Item key={form}>{CONTRACT_FORM_INFO[form].title}</List.Item>
                  ))}
                </List>
                <Anchor component="button" type="button" size="sm" onClick={() => goTo('review')}>
                  Ver cómo quedan en «Revisar»
                </Anchor>
              </Stack>
            </Popover.Dropdown>
          </Popover>
        </Group>
      </Paper>

      {optional.length > 0 && (
        <Disclosure
          label={`Opcionales (${optional.length})`}
          defaultOpened={
            optional.some(({ slot }) => filled(slot)) || optional.some(({ slot }) => slot === focus)
          }
        >
          <Stack gap="xs">{optional.map(({ slot }) => row(slot, false))}</Stack>
        </Disclosure>
      )}

      {leftovers.length > 0 && (
        <Paper radius="lg" p="md" bg="var(--mantine-color-yellow-light)">
          <Stack gap="sm">
            <Group justify="space-between" gap="xs">
              <div style={{ flex: 1, minWidth: 220 }}>
                <Text fw={600}>Ya no hacen falta</Text>
                <Text size="sm">
                  Con tu situación actual no se piden: no se incluirán. Quítalos o cambia tu
                  situación.
                </Text>
              </div>
              {!locked && (
                <Button
                  variant="default"
                  size="xs"
                  onClick={() => leftovers.forEach((slot) => setSlot(slot, []))}
                >
                  Quitarlos
                </Button>
              )}
            </Group>
            {leftovers.map((slot) => row(slot, false))}
          </Stack>
        </Paper>
      )}

      <StepFooter onBack={onBack} onNext={onNext} />
    </Stack>
  );
}

function SlotRow({
  procedure,
  slot,
  required,
  value,
  onChange,
  documents,
  exclude,
  proposal,
  locked,
  expanded,
  onToggle,
}: {
  procedure: ContractProcedure;
  slot: ContractSlot;
  required: boolean;
  value: string[];
  onChange: (update: SlotUpdate) => void;
  documents: DocumentDto[];
  exclude: ReadonlySet<string>;
  proposal: DocumentDto | undefined;
  locked: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const info = CONTRACT_SLOT_INFO[slot];
  // Con la cita médica pendiente, lo que se aporta de momento es el justificante.
  const appointment = slot === 'medical' && procedure.data.medicalStatus === 'appointment';
  const title = appointment ? 'Justificante de la cita del reconocimiento médico' : info.title;
  const byId = new Map(documents.map((document) => [document.id, document]));
  const attached = value.map((id) => byId.get(id));
  const outdated = attached.some((document) => document?.newerVersionId);
  const broken = attached.some((document) => document?.status === 'error');

  const status: ItemStatus =
    value.length > 0
      ? outdated || broken
        ? 'warning'
        : 'done'
      : required
        ? 'missing'
        : 'optional';
  const names = attached.map((document) => document?.name ?? 'Documento no disponible').join(', ');
  const summary =
    value.length > 0 ? (
      <>
        {names}
        {outdated && ' · Hay una versión más reciente'}
        {broken && ' · Con error de procesado'}
      </>
    ) : proposal ? (
      <>Propuesto: {proposal.name}</>
    ) : required ? (
      <Text span c="red" inherit>
        Falta
      </Text>
    ) : (
      'Opcional'
    );

  const action =
    locked || value.length > 0 ? undefined : proposal ? (
      <Button
        size="xs"
        variant="light"
        onClick={() => onChange((current) => [...current, proposal.id])}
      >
        Usar
      </Button>
    ) : (
      <Button size="xs" variant="default" onClick={onToggle}>
        Añadir
      </Button>
    );

  return (
    <ChecklistRow
      status={status}
      title={title}
      summary={summary}
      action={action}
      expanded={expanded}
      onToggle={onToggle}
    >
      <SlotPanel
        help={
          appointment
            ? 'Justificante de haber pedido cita para el reconocimiento médico. Cuando tengas el informe de aptitud tendrás que presentarlo también.'
            : info.help
        }
        note={info.original ? ORIGINAL_NOTE : undefined}
        value={value}
        onChange={onChange}
        documents={documents}
        candidateKinds={info.kinds}
        exclude={exclude}
        uploadKind={info.uploadKind}
        readOnly={locked}
      />
    </ChecklistRow>
  );
}
