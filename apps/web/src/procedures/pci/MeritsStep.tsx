import { CV_LEAF_SECTIONS, cvSectionHeading, getMeritType, type MeritDto } from '@docunex/shared';
import {
  Accordion,
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMerits } from '../../merits/api';
import { MeritScoreBadge } from '../../scoring/MeritScoreBadge';
import { ScoreSummaryCard } from '../../scoring/ScoreSummaryCard';
import { useMeritScore } from '../../scoring/useMeritScore';
import { useSetProcedureMerits } from '../api';
import type { StepProps } from '../kinds';
import { SaveIndicator } from '../SaveIndicator';
import { StepFooter, StepIntro } from '../ui';
import { useAutoSave } from '../useAutoSave';

/**
 * ③ Méritos que se incluyen y su orden dentro de cada apartado del CV, agrupados por apartado y
 * plegados: cada apartado muestra cuántos van seleccionados.
 */
export function MeritsStep({ procedure, locked, onBack, onNext }: StepProps) {
  const { data: merits, isPending } = useMerits();
  const [selected, setSelected] = useState(procedure.meritIds);
  const [opened, setOpened] = useState<string[]>([]);
  const save = useSetProcedureMerits(procedure.id);
  const state = useAutoSave(selected, (ids) => save.mutateAsync(ids));
  const referenceDate = procedure.position.deadline ?? procedure.date;
  const chosenMerits = useMemo(() => {
    if (!merits) return undefined;
    const ids = new Set(selected);
    return merits.filter((merit) => ids.has(merit.id));
  }, [merits, selected]);
  const score = useMeritScore(chosenMerits, { referenceDate });
  const allScore = useMeritScore(merits, { referenceDate });

  if (isPending || !merits) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }

  const byId = new Map(merits.map((merit) => [merit.id, merit]));
  // Si se borró un mérito seleccionado, deja de estarlo.
  const current = selected.filter((id) => byId.has(id));
  const sections = CV_LEAF_SECTIONS.map((section) => {
    const chosen = current.map((id) => byId.get(id)!).filter((m) => m.cvSection === section.code);
    // En una solicitud registrada solo se muestran los seleccionados.
    const others = locked
      ? []
      : merits.filter((m) => m.cvSection === section.code && !current.includes(m.id));
    return { section, chosen, others };
  }).filter(({ chosen, others }) => chosen.length + others.length > 0);

  const toggle = (merit: MeritDto, checked: boolean) =>
    setSelected(checked ? [...current, merit.id] : current.filter((id) => id !== merit.id));
  const setSection = (all: MeritDto[], checked: boolean) => {
    const ids = new Set(all.map((merit) => merit.id));
    setSelected(
      checked
        ? [...current, ...all.filter((merit) => !current.includes(merit.id)).map((m) => m.id)]
        : current.filter((id) => !ids.has(id)),
    );
  };

  /** Intercambia el mérito con el anterior o el siguiente seleccionado de su apartado. */
  const move = (chosen: MeritDto[], index: number, offset: -1 | 1) => {
    const a = current.indexOf(chosen[index]!.id);
    const b = current.indexOf(chosen[index + offset]!.id);
    const next = [...current];
    [next[a], next[b]] = [next[b]!, next[a]!];
    setSelected(next);
  };

  return (
    <Stack gap="lg">
      <StepIntro>
        Marca los méritos que quieres incluir. En el currículum van por apartados y, dentro de cada
        uno, en el orden de esta lista.
      </StepIntro>

      <Paper withBorder radius="lg" p="md">
        <Group justify="space-between" gap="sm">
          <div>
            <Text fw={600}>
              {current.length} de {merits.length} méritos seleccionados
            </Text>
            {!locked && <SaveIndicator state={state} />}
          </div>
          {!locked && (
            <Group gap="xs">
              <Button
                variant="default"
                size="xs"
                onClick={() => setSelected(merits.map((m) => m.id))}
              >
                Todos
              </Button>
              <Button variant="default" size="xs" onClick={() => setSelected([])}>
                Ninguno
              </Button>
            </Group>
          )}
        </Group>
      </Paper>

      {score && (
        <ScoreSummaryCard
          summary={score}
          description={`Con los méritos seleccionados; los periodos se cuentan hasta ${
            procedure.position.deadline
              ? 'el fin del plazo de la plaza'
              : procedure.date
                ? 'la fecha de la solicitud'
                : 'hoy'
          }. Los que no marques no suman.`}
        />
      )}

      {sections.length === 0 ? (
        <Text c="dimmed">
          No tienes méritos.{' '}
          <Anchor component={Link} to="/meritos">
            Añádelos en Méritos
          </Anchor>
          .
        </Text>
      ) : (
        <Accordion
          multiple
          value={opened}
          onChange={setOpened}
          variant="separated"
          radius="lg"
          chevronPosition="right"
        >
          {sections.map(({ section, chosen, others }) => {
            const all = [...chosen, ...others];
            const withoutDocuments = chosen.filter((merit) => merit.documents.length === 0).length;
            return (
              <Accordion.Item key={section.code} value={section.code}>
                <Accordion.Control>
                  <Group justify="space-between" gap="xs">
                    <Text fw={600} size="sm" style={{ flex: 1, minWidth: 180 }}>
                      {cvSectionHeading(section.code)}
                    </Text>
                    <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
                      {withoutDocuments > 0 && (
                        <Badge color="red" variant="light" size="md">
                          {withoutDocuments} sin justificante
                        </Badge>
                      )}
                      {section.single && chosen.length > 1 && (
                        <Badge color="yellow" variant="light" size="md">
                          Una sola entrada
                        </Badge>
                      )}
                      <Badge
                        color={chosen.length > 0 ? undefined : 'gray'}
                        variant="light"
                        size="md"
                      >
                        {chosen.length}/{all.length}
                      </Badge>
                    </Group>
                  </Group>
                </Accordion.Control>
                <Accordion.Panel>
                  <Stack gap={6}>
                    {!locked && all.length > 1 && (
                      <Group gap="xs">
                        <Anchor
                          component="button"
                          type="button"
                          size="sm"
                          onClick={() => setSection(all, true)}
                        >
                          Marcar todos
                        </Anchor>
                        <Anchor
                          component="button"
                          type="button"
                          size="sm"
                          onClick={() => setSection(all, false)}
                        >
                          Ninguno
                        </Anchor>
                      </Group>
                    )}
                    {section.single && chosen.length > 1 && (
                      <Text size="sm" c="yellow.8">
                        La plantilla del CV prevé una sola entrada en este apartado.
                      </Text>
                    )}
                    {all.map((merit, index) => {
                      const isChosen = index < chosen.length;
                      // Los no seleccionados muestran lo que sumarían (calculado con todos los méritos).
                      const rowScore = isChosen ? score : allScore;
                      return (
                        <Paper
                          key={merit.id}
                          withBorder
                          radius="md"
                          px="sm"
                          py="xs"
                          opacity={isChosen ? 1 : 0.75}
                        >
                          <Group wrap="nowrap" gap="sm">
                            <Checkbox
                              checked={isChosen}
                              disabled={locked}
                              onChange={(event) => toggle(merit, event.currentTarget.checked)}
                              aria-label={`Incluir ${merit.summary}`}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <Text size="sm" fw={500} lineClamp={2}>
                                {merit.summary}
                              </Text>
                              <Group gap="xs">
                                <Text size="xs" c="dimmed">
                                  {getMeritType(merit.type).label}
                                </Text>
                                {rowScore && (
                                  <MeritScoreBadge
                                    score={rowScore.byMerit.get(merit.id)}
                                    baremo={rowScore.baremo}
                                    unscoredReason={
                                      rowScore.unscored.find((u) => u.meritId === merit.id)?.reason
                                    }
                                  />
                                )}
                                {merit.documents.length === 0 && (
                                  <Anchor
                                    component={Link}
                                    to={`/meritos/${merit.id}`}
                                    size="xs"
                                    c="red"
                                  >
                                    Sin justificante
                                  </Anchor>
                                )}
                              </Group>
                            </div>
                            {isChosen && !locked && chosen.length > 1 && (
                              <Group gap={0} wrap="nowrap">
                                <ActionIcon
                                  variant="subtle"
                                  color="gray"
                                  aria-label={`Mover arriba ${merit.summary}`}
                                  disabled={index === 0}
                                  onClick={() => move(chosen, index, -1)}
                                >
                                  <IconArrowUp size={16} />
                                </ActionIcon>
                                <ActionIcon
                                  variant="subtle"
                                  color="gray"
                                  aria-label={`Mover abajo ${merit.summary}`}
                                  disabled={index === chosen.length - 1}
                                  onClick={() => move(chosen, index, 1)}
                                >
                                  <IconArrowDown size={16} />
                                </ActionIcon>
                              </Group>
                            )}
                          </Group>
                        </Paper>
                      );
                    })}
                  </Stack>
                </Accordion.Panel>
              </Accordion.Item>
            );
          })}
        </Accordion>
      )}

      <StepFooter onBack={onBack} onNext={onNext} />
    </Stack>
  );
}
