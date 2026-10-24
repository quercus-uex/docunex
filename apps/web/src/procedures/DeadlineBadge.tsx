import { businessDaysLeft } from '@docunex/shared';
import { Badge, Tooltip } from '@mantine/core';
import { IconClock } from '@tabler/icons-react';
import { formatIsoDate, todayIso } from '../utils/format';

/** Fin del plazo con los días hábiles que quedan; en rojo si quedan pocos. */
export function DeadlineBadge({ deadline }: { deadline: string | null }) {
  if (!deadline) return null;
  const today = todayIso();
  const left = businessDaysLeft(today, deadline);
  const passed = deadline < today;
  const label = passed
    ? `Plazo vencido el ${formatIsoDate(deadline)}`
    : deadline === today
      ? 'El plazo termina hoy'
      : `Plazo: ${formatIsoDate(deadline)} · ${left === 1 ? 'queda 1 día hábil' : `quedan ${left} días hábiles`}`;
  return (
    <Tooltip
      label="Días hábiles: sin sábados, domingos ni festivos nacionales y de Extremadura (no se cuentan los locales)."
      multiline
      w={280}
      withArrow
    >
      <Badge
        variant="light"
        color={passed || left <= 2 ? 'red' : left <= 5 ? 'yellow' : 'blue'}
        leftSection={<IconClock size={14} />}
        maw="100%"
        h="auto"
        py={2}
        styles={{ root: { textTransform: 'none' }, label: { whiteSpace: 'normal' } }}
      >
        {label}
      </Badge>
    </Tooltip>
  );
}
