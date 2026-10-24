import { PROCEDURE_STATUS_LABELS, type ProcedureStatus } from '@docunex/shared';
import { Badge } from '@mantine/core';

const COLORS: Record<ProcedureStatus, string> = {
  draft: 'gray',
  generated: 'blue',
  registered: 'green',
  closed: 'dark',
};

export function ProcedureStatusBadge({ status }: { status: ProcedureStatus }) {
  return (
    <Badge color={COLORS[status]} variant="light">
      {PROCEDURE_STATUS_LABELS[status]}
    </Badge>
  );
}
