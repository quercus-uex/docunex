import type { ProcedureDtoOf } from '@docunex/shared';
import { Paper, Stack, Text } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useState } from 'react';
import { formatIsoDate } from '../../utils/format';
import { useUpdateProcedure } from '../api';
import type { StepProps } from '../kinds';
import { PositionCard } from '../PositionCard';
import { SaveIndicator } from '../SaveIndicator';
import { StepFooter, StepIntro } from '../ui';
import { useAutoSave } from '../useAutoSave';

/** ① Plaza y fecha de la solicitud. Los textos de RedSara están en Presentar. */
export function PciDataStep({
  procedure,
  locked,
  onNext,
}: StepProps<ProcedureDtoOf<'pci_application'>>) {
  const update = useUpdateProcedure(procedure.id);
  const [date, setDate] = useState(procedure.date);
  const state = useAutoSave(date, (value) => update.mutateAsync({ date: value }));
  const { resolutionDate } = procedure.position;

  return (
    <Stack gap="lg">
      <StepIntro>
        Comprueba la plaza a la que te presentas y la fecha que llevarán la solicitud (Anexo III) y
        la portada del currículum.
      </StepIntro>
      <PositionCard
        procedure={procedure}
        locked={locked}
        missing={resolutionDate ? [] : ['fecha de la resolución de la convocatoria']}
        details={
          resolutionDate && (
            <Text size="sm" c="dimmed">
              Convocatoria resuelta el {formatIsoDate(resolutionDate)}
            </Text>
          )
        }
      />
      <Paper withBorder radius="lg" p="md">
        <DateInput
          label="Fecha de la solicitud"
          description="Normalmente, el día en que la presentas."
          valueFormat="DD/MM/YYYY"
          clearable={!locked}
          readOnly={locked}
          value={date}
          onChange={setDate}
          error={date ? undefined : 'Indica la fecha'}
          maw={320}
        />
      </Paper>
      <StepFooter onNext={onNext} aside={!locked && <SaveIndicator state={state} />} />
    </Stack>
  );
}
