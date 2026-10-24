import { PROCEDURE_KIND_INFO, type ProcedureKind } from '@docunex/shared';
import { Badge } from '@mantine/core';

const KIND_COLORS: Record<ProcedureKind, string> = {
  pci_application: 'grape',
  contract_formalization: 'teal',
};

export function ProcedureKindBadge({ kind }: { kind: ProcedureKind }) {
  return (
    <Badge variant="light" color={KIND_COLORS[kind]} style={{ textTransform: 'none' }}>
      {PROCEDURE_KIND_INFO[kind].shortLabel}
    </Badge>
  );
}
