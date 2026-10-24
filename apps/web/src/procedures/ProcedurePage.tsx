import { isProcedureLocked, PROCEDURE_KIND_INFO, type ProcedureDto } from '@docunex/shared';
import {
  ActionIcon,
  Alert,
  Anchor,
  Box,
  Button,
  Center,
  Group,
  Loader,
  Menu,
  Modal,
  Paper,
  Progress,
  Stack,
  Stepper,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconArrowLeft,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDots,
  IconLock,
  IconTrash,
} from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { helpSectionForStep } from '../help/faq';
import { StepHelpButton } from '../help/StepHelpButton';
import { useProfile } from '../profile/api';
import { AddToCalendarButton } from './AddToCalendarButton';
import { useDeleteProcedure, useProcedure, useValidation } from './api';
import { DeadlineControl } from './DeadlineControl';
import { procedureSteps, type StepDef, type StepKey } from './kinds';
import { ProcedureStatusBadge } from './ProcedureStatusBadge';
import { ReuseProcedureModal } from './ReuseProcedureModal';

/**
 * Asistente de un trámite (`/tramites/:id`): los pasos propios de su tipo y después revisar y
 * presentar. Con `registry` se abre en Presentar (`/tramites/:id/registro`).
 */
export function ProcedurePage({ registry = false }: { registry?: boolean }) {
  const { id = '' } = useParams();
  const { data: procedure, isPending, error } = useProcedure(id);

  if (isPending) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  if (error) {
    return (
      <Stack>
        <BackLink />
        <Alert color="red" title="No se pudo cargar el trámite">
          {error.message}
        </Alert>
      </Stack>
    );
  }
  return <Wizard key={procedure.id} procedure={procedure} registry={registry} />;
}

function BackLink() {
  return (
    <Anchor component={Link} to="/tramites" size="sm" underline="hover">
      <Group gap={4}>
        <IconArrowLeft size={18} />
        Trámites
      </Group>
    </Anchor>
  );
}

function Wizard({ procedure, registry }: { procedure: ProcedureDto; registry: boolean }) {
  const locked = isProcedureLocked(procedure.status);
  const { data: profile } = useProfile();
  const { data: validation } = useValidation(procedure.id, !locked);
  const steps = procedureSteps(procedure, { profile, validation });
  const last = steps.length - 1;
  // Con un expediente generado (o ya registrado) se abre directamente en Presentar.
  const [step, setStep] = useState(() =>
    registry || locked || procedure.latestPackage ? last : 0,
  );
  const [focus, setFocus] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reusing, setReusing] = useState(false);

  const show = (index: number, nextFocus: string | null = null) => {
    setStep(Math.max(0, Math.min(last, index)));
    setFocus(nextFocus);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const current = steps[step]!;
  const props = {
    procedure,
    locked,
    focus,
    onNext: () => show(step + 1),
    onBack: () => show(step - 1),
    goTo: (key: StepKey, nextFocus?: string) =>
      show(
        steps.findIndex((def) => def.key === key),
        nextFocus ?? null,
      ),
  };

  return (
    <Stack gap="lg" maw={1100} w="100%" mx="auto">
      <BackLink />
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <Stack gap={4} style={{ minWidth: 0 }}>
          <Title order={2}>{PROCEDURE_KIND_INFO[procedure.kind].label}</Title>
          <Text c="dimmed" lineClamp={2} style={{ overflowWrap: 'anywhere' }}>
            Plaza {procedure.position.code}
            {procedure.position.title && ` · ${procedure.position.title}`}
          </Text>
          <Group gap="xs" mt={4}>
            <ProcedureStatusBadge status={procedure.status} />
            <DeadlineControl procedure={procedure} locked={locked} />
            {!locked && <AddToCalendarButton procedure={procedure} />}
          </Group>
        </Stack>
        <Group gap={4} wrap="nowrap">
          <StepHelpButton sectionId={helpSectionForStep(procedure.kind, current.key)} />
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ActionIcon variant="subtle" color="gray" aria-label="Más acciones">
                <IconDots size={20} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {procedure.kind === 'pci_application' && (
                <Menu.Item leftSection={<IconCopy size={16} />} onClick={() => setReusing(true)}>
                  Usar para otra convocatoria
                </Menu.Item>
              )}
              <Menu.Item
                color="red"
                leftSection={<IconTrash size={16} />}
                onClick={() => setDeleting(true)}
              >
                Eliminar el trámite
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>
      {locked && (
        <Alert color="gray" variant="light" icon={<IconLock />}>
          Trámite {procedure.status === 'closed' ? 'cerrado' : 'registrado'} con el nº{' '}
          {procedure.registryEntries[0]?.number}: se puede consultar, pero ya no se modifica. El
          expediente presentado queda guardado tal cual.
        </Alert>
      )}

      <Box visibleFrom="sm">
        <Stepper active={step} onStepClick={(index) => show(index)} size="sm" allowNextStepsSelect>
          {steps.map((def) => (
            <Stepper.Step key={def.key} label={def.label} description={def.hint} />
          ))}
        </Stepper>
      </Box>
      <Box hiddenFrom="sm">
        <CompactStepNav steps={steps} active={step} onSelect={(index) => show(index)} />
      </Box>

      <Box>{current.render(props)}</Box>

      <DeleteProcedureModal
        procedure={procedure}
        opened={deleting}
        onClose={() => setDeleting(false)}
      />
      <ReuseProcedureModal
        procedure={procedure}
        opened={reusing}
        onClose={() => setReusing(false)}
      />
    </Stack>
  );
}

/** En pantallas estrechas: "Paso 2 de 4" con el nombre del paso y un menú para saltar a otro. */
function CompactStepNav({
  steps,
  active,
  onSelect,
}: {
  steps: StepDef[];
  active: number;
  onSelect: (index: number) => void;
}) {
  const current = steps[active]!;
  return (
    <Paper withBorder radius="lg" p="sm">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <div style={{ minWidth: 0 }}>
            <Text size="xs" c="dimmed">
              Paso {active + 1} de {steps.length}
            </Text>
            <Text fw={700} truncate>
              {current.label}
              {current.hint && (
                <Text span size="sm" c="dimmed" fw={400}>
                  {' '}
                  · {current.hint}
                </Text>
              )}
            </Text>
          </div>
          <Menu position="bottom-end">
            <Menu.Target>
              <Button variant="default" size="xs" rightSection={<IconChevronDown size={14} />}>
                Pasos
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {steps.map((def, index) => (
                <Menu.Item
                  key={def.key}
                  onClick={() => onSelect(index)}
                  leftSection={
                    index < active ? (
                      <IconCheck size={16} />
                    ) : (
                      <Text span size="sm" w={16} ta="center">
                        {index + 1}
                      </Text>
                    )
                  }
                  fw={index === active ? 700 : undefined}
                >
                  {def.label}
                  {def.hint && (
                    <Text size="xs" c="dimmed">
                      {def.hint}
                    </Text>
                  )}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </Group>
        <Progress
          value={((active + 1) / steps.length) * 100}
          size="sm"
          aria-label={`Paso ${active + 1} de ${steps.length}`}
        />
      </Stack>
    </Paper>
  );
}

function DeleteProcedureModal({
  procedure,
  opened,
  onClose,
}: {
  procedure: ProcedureDto;
  opened: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const remove = useDeleteProcedure();
  return (
    <Modal opened={opened} onClose={onClose} title="Eliminar trámite">
      <Stack>
        <Text>
          ¿Seguro que quieres eliminar el trámite «
          {PROCEDURE_KIND_INFO[procedure.kind].label.toLowerCase()}» de la plaza{' '}
          {procedure.position.code}? Se borrarán también sus expedientes generados. Tus méritos y
          documentos no se tocan.
        </Text>
        {isProcedureLocked(procedure.status) && (
          <Alert color="red" variant="light">
            Está registrado: perderás el expediente que presentaste y su nº de registro.
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            color="red"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(procedure.id, {
                onSuccess: () => {
                  notifications.show({ color: 'green', message: 'Trámite eliminado' });
                  void navigate('/tramites');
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
