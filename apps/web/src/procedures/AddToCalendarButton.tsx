import {
  buildIcs,
  deadlineCalendarEvent,
  deadlineIcsFilename,
  type ProcedureDto,
} from '@docunex/shared';
import { ActionIcon, Tooltip } from '@mantine/core';
import { IconCalendarPlus } from '@tabler/icons-react';
import { todayIso } from '../utils/format';

/** Descarga un fichero en el navegador. */
function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Algunos navegadores leen el enlace después del clic: se libera un poco más tarde.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Botón discreto junto al plazo: descarga un `.ics` con el último día del plazo y avisos tres días y
 * un día antes, que se abre con el calendario del ordenador o del móvil.
 */
export function AddToCalendarButton({ procedure }: { procedure: ProcedureDto }) {
  if (!procedure.deadline || procedure.deadline < todayIso()) return null;
  const save = () => {
    const event = deadlineCalendarEvent(
      procedure,
      `${window.location.origin}/tramites/${procedure.id}`,
    );
    if (event) download(buildIcs(event), deadlineIcsFilename(procedure), 'text/calendar');
  };
  return (
    <Tooltip label="Añadir el plazo a tu calendario, con avisos 3 días y 1 día antes" withArrow>
      <ActionIcon
        variant="subtle"
        color="gray"
        size="md"
        onClick={save}
        aria-label="Añadir el plazo al calendario"
      >
        <IconCalendarPlus size={18} />
      </ActionIcon>
    </Tooltip>
  );
}
