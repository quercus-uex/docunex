import {
  businessDaysDeadline,
  CONTRACT_DEADLINE_BUSINESS_DAYS,
  POSITION_STAGE_LABELS,
  type ProcedureDto,
  type ProcedureDtoOf,
} from '@docunex/shared';
import { Anchor, Button, Popover, Stack, Text, UnstyledButton } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import { IconCalendarEvent } from '@tabler/icons-react';
import { usePositions } from '../positions/api';
import { useUpdateProcedure } from './api';
import { useSaveContractData } from './contract/useSaveContractData';
import { DeadlineBadge } from './DeadlineBadge';

/**
 * Plazo del trámite en la cabecera. En la formalización del contrato se puede cambiar: con la fecha
 * del acta se calcula el fin del plazo (10 días hábiles), que también se puede corregir a mano.
 */
export function DeadlineControl({
  procedure,
  locked,
}: {
  procedure: ProcedureDto;
  locked: boolean;
}) {
  if (locked) return null;
  if (procedure.kind !== 'contract_formalization') {
    return <DeadlineBadge deadline={procedure.deadline} />;
  }
  return (
    <Popover width={320} position="bottom-end" withArrow shadow="md" trapFocus>
      <Popover.Target>
        {procedure.deadline ? (
          <UnstyledButton aria-label="Cambiar el plazo">
            <DeadlineBadge deadline={procedure.deadline} />
          </UnstyledButton>
        ) : (
          <Button variant="light" size="xs" leftSection={<IconCalendarEvent size={16} />}>
            Indicar el plazo
          </Button>
        )}
      </Popover.Target>
      <Popover.Dropdown>
        <ContractDeadlineForm procedure={procedure} />
      </Popover.Dropdown>
    </Popover>
  );
}

function ContractDeadlineForm({
  procedure,
}: {
  procedure: ProcedureDtoOf<'contract_formalization'>;
}) {
  const { data: positions = [] } = usePositions();
  const { save } = useSaveContractData(procedure);
  const update = useUpdateProcedure(procedure.id);
  const position = positions.find((p) => p.id === procedure.position.id);
  const documents = position?.uexStatus?.documents;
  const minutes = documents?.secondMinutes
    ? { url: documents.secondMinutes, stage: 'secondMinutes' as const }
    : documents?.firstMinutes
      ? { url: documents.firstMinutes, stage: 'firstMinutes' as const }
      : null;
  const fail = (error: Error) =>
    notifications.show({ color: 'red', title: 'No se pudo guardar', message: error.message });

  return (
    <Stack gap="sm">
      <DateInput
        label="Publicación del acta"
        description={
          minutes ? (
            <Anchor href={minutes.url} target="_blank" rel="noreferrer" inherit>
              Ver el {POSITION_STAGE_LABELS[minutes.stage].toLowerCase()} publicado
            </Anchor>
          ) : (
            'El plazo empieza a contar el día siguiente'
          )
        }
        valueFormat="DD/MM/YYYY"
        clearable
        value={procedure.data.minutesDate}
        onChange={(value) =>
          void save(
            { minutesDate: value },
            value ? { deadline: businessDaysDeadline(value, CONTRACT_DEADLINE_BUSINESS_DAYS) } : {},
          ).catch(fail)
        }
        popoverProps={{ withinPortal: false }}
      />
      <DateInput
        label="Fin del plazo"
        description={`${CONTRACT_DEADLINE_BUSINESS_DAYS} días hábiles desde el acta. Compruébalo: no se cuentan los festivos locales.`}
        valueFormat="DD/MM/YYYY"
        clearable
        value={procedure.deadline}
        onChange={(value) => update.mutate({ deadline: value }, { onError: fail })}
        popoverProps={{ withinPortal: false }}
      />
      <Text size="xs" c="dimmed">
        Los cambios se guardan solos.
      </Text>
    </Stack>
  );
}
