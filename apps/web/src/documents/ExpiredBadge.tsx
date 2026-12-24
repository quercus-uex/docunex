import type { DocumentDto } from '@docunex/shared';
import { Badge, Tooltip } from '@mantine/core';
import { formatIsoDate } from '../utils/format';
import { isExpired } from './kinds';

/** «Caducado», en un documento de identidad o de residencia cuya caducidad ya ha pasado. */
export function ExpiredBadge({ document }: { document: Pick<DocumentDto, 'kind' | 'expiresAt'> }) {
  if (!isExpired(document)) return null;
  return (
    <Tooltip
      label={`Caducó el ${formatIsoDate(document.expiresAt)}: aporta el renovado o el resguardo de la renovación.`}
      multiline
      w={280}
      withArrow
    >
      <Badge color="red" variant="light" size="md" tt="none">
        Caducado
      </Badge>
    </Tooltip>
  );
}
