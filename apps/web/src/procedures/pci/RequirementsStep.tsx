import {
  type DocumentDto,
  type DocumentKind,
  PCI_REQUIREMENT_KINDS,
  slotCandidates,
} from '@docunex/shared';
import { Button, Center, Group, Loader, Paper, Progress, Stack, Text } from '@mantine/core';
import { IconSparkles } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { useDocuments } from '../../documents/api';
import { useProfile } from '../../profile/api';
import { ChecklistRow } from '../checklist/ChecklistRow';
import { SlotPanel } from '../checklist/SlotPanel';
import { type SlotUpdate, useSlotDocuments } from '../checklist/useSlotDocuments';
import type { StepProps } from '../kinds';
import { SaveIndicator } from '../SaveIndicator';
import { Disclosure, type ItemStatus, StepFooter, StepIntro } from '../ui';

const SLOT = 'requirements';

type GroupKey = 'degree' | 'transcript' | 'other';

/**
 * Los documentos del bloque 5 van todos en un mismo hueco; aquí se reparten en filas (título,
 * certificación académica, otros) por el tipo que indica su contenido, para ver de un vistazo qué
 * falta.
 */
const GROUPS: Record<
  GroupKey,
  { title: string; help: string; kinds: readonly DocumentKind[]; uploadKind: DocumentKind }
> = {
  degree: {
    title: 'Título',
    help: 'El título que exige la plaza o, si es extranjero, su homologación. Si lo acreditas con el código QR de verificación de tu perfil, no hace falta aportarlo.',
    kinds: ['degree', 'degree_recognition'],
    uploadKind: 'degree',
  },
  transcript: {
    title: 'Certificación académica',
    help: 'La certificación académica personal con la nota media del expediente.',
    kinds: ['transcript'],
    uploadKind: 'transcript',
  },
  other: {
    title: 'Otros requisitos',
    help: 'Cualquier otro documento que acredite un requisito de la convocatoria.',
    kinds: [],
    uploadKind: 'other',
  },
};

const ORDER: GroupKey[] = ['degree', 'transcript', 'other'];

/**
 * Fila de un documento según el tipo que propone su contenido (o el suyo, si no propone otro): el
 * mismo criterio con el que se proponen, para que lo que se usa como título aparezca en "Título".
 */
function groupOf(document: DocumentDto | undefined): GroupKey {
  if (!document) return 'other';
  const kind = document.suggestion?.kind ?? document.kind;
  if (GROUPS.degree.kinds.includes(kind)) return 'degree';
  if (GROUPS.transcript.kinds.includes(kind)) return 'transcript';
  return 'other';
}

/** ② Documentos justificativos de los requisitos (bloque 5). */
export function RequirementsStep({ procedure, locked, onBack, onNext, focus }: StepProps) {
  const { data: profile } = useProfile();
  const { data: documents = [], isPending } = useDocuments();
  const { slots, setSlot, used, state } = useSlotDocuments(procedure);
  const [expanded, setExpanded] = useState<GroupKey | null>(
    focus && focus in GROUPS ? (focus as GroupKey) : null,
  );

  if (isPending) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }

  const byId = new Map(documents.map((document) => [document.id, document]));
  const ids = slots[SLOT] ?? [];
  const split = (list: string[]) => (group: GroupKey) =>
    list.filter((id) => groupOf(byId.get(id)) === group);
  const idsOf = split(ids);
  /**
   * Cambia los documentos de una fila partiendo de los que haya en el hueco al aplicarse, manteniendo
   * el orden título → certificación → otros.
   */
  const setGroup = (group: GroupKey, update: SlotUpdate) =>
    setSlot(SLOT, (current) => {
      const of = split(current);
      return ORDER.flatMap((key) => {
        if (key !== group) return of(key);
        return typeof update === 'function' ? update(of(key)) : update;
      });
    });
  const verifications = profile?.degreeVerifications.length ?? 0;

  const proposals = new Map<GroupKey, DocumentDto>();
  if (!locked) {
    const taken = new Set(used);
    for (const group of ['degree', 'transcript'] as const) {
      if (idsOf(group).length > 0 || (group === 'degree' && verifications > 0)) continue;
      const candidate = slotCandidates(documents, GROUPS[group].kinds, taken).find(
        (document) => groupOf(document) === group,
      );
      if (!candidate) continue;
      taken.add(candidate.id);
      proposals.set(group, candidate);
    }
  }
  const done = (group: GroupKey) =>
    idsOf(group).length > 0 || (group === 'degree' && verifications > 0);
  const ready = (['degree', 'transcript'] as const).filter(done).length;

  const row = (group: GroupKey, recommended: boolean) => {
    const value = idsOf(group);
    const attached = value.map((id) => byId.get(id));
    const outdated = attached.some((document) => document?.newerVersionId);
    const proposal = proposals.get(group);
    const status: ItemStatus = done(group)
      ? outdated
        ? 'warning'
        : 'done'
      : recommended
        ? 'missing'
        : 'optional';
    let summary: ReactNode;
    if (value.length > 0) {
      summary = `${attached.map((document) => document?.name ?? 'Documento no disponible').join(', ')}${outdated ? ' · Hay una versión más reciente' : ''}`;
    } else if (group === 'degree' && verifications > 0) {
      summary = 'Acreditado con el código QR de verificación de tu perfil';
    } else if (proposal) {
      summary = `Propuesto: ${proposal.name}`;
    } else {
      summary = recommended ? 'Falta' : 'Opcional';
    }
    const toggle = () => setExpanded((current) => (current === group ? null : group));
    const action =
      locked || done(group) ? undefined : proposal ? (
        <Button
          size="xs"
          variant="light"
          onClick={() => setGroup(group, (current) => [...current, proposal.id])}
        >
          Usar
        </Button>
      ) : (
        <Button size="xs" variant="default" onClick={toggle}>
          Añadir
        </Button>
      );
    return (
      <ChecklistRow
        key={group}
        status={status}
        title={GROUPS[group].title}
        summary={summary}
        action={action}
        expanded={expanded === group}
        onToggle={toggle}
      >
        <SlotPanel
          help={GROUPS[group].help}
          value={value}
          onChange={(update) => setGroup(group, update)}
          slotIds={ids}
          documents={documents}
          candidateKinds={GROUPS[group].kinds}
          accepts={(document) => groupOf(document) === group}
          exclude={used}
          uploadKind={GROUPS[group].uploadKind}
          readOnly={locked}
          kindChoices={PCI_REQUIREMENT_KINDS}
        />
      </ChecklistRow>
    );
  };

  return (
    <Stack gap="lg">
      <StepIntro>
        Los documentos que acreditan los requisitos de la plaza: normalmente el título y la
        certificación académica.
      </StepIntro>
      <Disclosure label="¿Dónde van en el expediente?">
        <Text size="sm" c="dimmed" maw={720}>
          Forman el bloque 5 del expediente y llevan los primeros números DOC_nn. Si alguno
          justifica también un mérito, conserva su número y no se repite. Si un documento aparece en
          la fila equivocada, cambia su tipo.
        </Text>
      </Disclosure>

      <Paper withBorder radius="lg" p="md">
        <Stack gap={8}>
          <Group justify="space-between" gap="xs">
            <Text fw={600}>
              {ready === 2 ? 'Tienes los dos documentos habituales' : `${ready} de 2 listos`}
            </Text>
            {!locked && <SaveIndicator state={state} />}
          </Group>
          <Progress
            value={(ready / 2) * 100}
            color={ready === 2 ? 'green' : undefined}
            aria-label="Requisitos listos"
          />
        </Stack>
      </Paper>

      {proposals.size > 1 && (
        <Paper radius="lg" p="md" bg="var(--mantine-primary-color-light)">
          <Group justify="space-between" gap="sm">
            <Group gap="sm" wrap="nowrap" style={{ flex: 1, minWidth: 220 }}>
              <IconSparkles size={22} color="var(--mantine-primary-color-filled)" aria-hidden />
              <Text size="sm">
                Hemos encontrado entre tus documentos el título y la certificación.
              </Text>
            </Group>
            <Button
              onClick={() =>
                setSlot(SLOT, (current) => {
                  const of = split(current);
                  return ORDER.flatMap((key) => {
                    const proposal = proposals.get(key);
                    return proposal ? [...of(key), proposal.id] : of(key);
                  });
                })
              }
            >
              Usar los {proposals.size} documentos propuestos
            </Button>
          </Group>
        </Paper>
      )}

      <Stack gap="xs">
        {row('degree', true)}
        {row('transcript', true)}
      </Stack>
      <Disclosure label="Otros requisitos (opcional)" defaultOpened={idsOf('other').length > 0}>
        {row('other', false)}
      </Disclosure>

      <StepFooter onBack={onBack} onNext={onNext} />
    </Stack>
  );
}
