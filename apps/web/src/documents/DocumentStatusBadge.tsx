import type { DocumentDto } from '@docunex/shared';
import { Badge, Loader, Tooltip } from '@mantine/core';
import { AUTHENTICITY_HELP } from './kinds';

export function DocumentStatusBadge({
  document,
  hideReady = false,
}: {
  document: Pick<DocumentDto, 'status' | 'errorMessage'> &
    Partial<Pick<DocumentDto, 'authenticity'>>;
  /** No muestra nada para un documento listo sin firma ni código (en listas, para no saturar). */
  hideReady?: boolean;
}) {
  if (document.status === 'processing') {
    return (
      <Badge color="blue" variant="light" leftSection={<Loader size={10} color="blue" />}>
        Procesando
      </Badge>
    );
  }
  if (document.status === 'error') {
    return (
      <Tooltip label={document.errorMessage} multiline w={280} withArrow>
        <Badge color="red" variant="light">
          Error
        </Badge>
      </Tooltip>
    );
  }
  if (document.authenticity === 'signature' || document.authenticity === 'code') {
    return (
      <Tooltip label={AUTHENTICITY_HELP[document.authenticity]} multiline w={280} withArrow>
        <Badge color="teal" variant="light">
          {document.authenticity === 'signature' ? 'Firma electrónica' : 'Con CSV'}
        </Badge>
      </Tooltip>
    );
  }
  if (hideReady) return null;
  return (
    <Badge color="green" variant="light">
      Listo
    </Badge>
  );
}
