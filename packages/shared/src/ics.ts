import { PROCEDURE_KIND_INFO, type ProcedureDto } from './procedures.js';

/**
 * Ficheros de calendario (iCalendar, RFC 5545) para añadir el fin del plazo de un trámite al
 * calendario del usuario (Outlook, Google Calendar, Thunderbird…). Se generan en el navegador.
 */

/** Aviso antes del evento: `daysBefore` días antes, a la hora `hour` (hora local). */
export interface CalendarAlarm {
  daysBefore: number;
  hour: number;
}

/** Evento de día completo. */
export interface CalendarEvent {
  /** Identificador estable: si se vuelve a importar, el calendario lo actualiza en vez de duplicarlo. */
  uid: string;
  /** Día del evento (ISO, `AAAA-MM-DD`). */
  date: string;
  title: string;
  description?: string;
  url?: string;
  alarms?: CalendarAlarm[];
}

/** Avisos del plazo: tres días antes y el día anterior, a las 9:00. */
export const DEADLINE_ALARMS: readonly CalendarAlarm[] = [
  { daysBefore: 3, hour: 9 },
  { daysBefore: 1, hour: 9 },
];

/** Escapa un valor TEXT: barra invertida, punto y coma, coma y saltos de línea. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Octetos de un carácter (punto de código) en UTF-8. */
function utf8Bytes(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
}

/** Longitud de un texto en octetos UTF-8. */
export function utf8Length(text: string): number {
  let length = 0;
  for (const char of text) length += utf8Bytes(char);
  return length;
}

/**
 * Parte una línea en trozos de 75 octetos como mucho (las de continuación empiezan con un espacio,
 * que cuenta), sin cortar un carácter UTF-8 por la mitad.
 */
export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = utf8Bytes(char);
    if (size + bytes > 75) {
      parts.push(current);
      current = ' ';
      size = 1;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n');
}

/** `2026-11-04` → `20261104`. */
function icsDate(iso: string): string {
  return iso.replaceAll('-', '');
}

/** Día siguiente a una fecha ISO (fin exclusivo de un evento de día completo). */
function nextDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** Marca de tiempo UTC: `20261024T101500Z`. */
function icsTimestamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/**
 * Disparador de un aviso, relativo al inicio del evento (las 0:00 del día): tres días antes a las
 * 9:00 son 63 horas antes, `-P2DT15H`.
 */
export function alarmTrigger({ daysBefore, hour }: CalendarAlarm): string {
  const hours = daysBefore * 24 - hour;
  if (hours <= 0) return `PT${-hours}H`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return `-P${days > 0 ? `${days}D` : ''}${rest > 0 ? `T${rest}H` : ''}`;
}

/** Fichero `.ics` con un evento de día completo y sus avisos. */
export function buildIcs(event: CalendarEvent, now: Date = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DocUNEx//Plazos de trámites//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${icsTimestamp(now)}`,
    `DTSTART;VALUE=DATE:${icsDate(event.date)}`,
    `DTEND;VALUE=DATE:${icsDate(nextDay(event.date))}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    ...(event.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
    ...(event.url ? [`URL:${event.url}`] : []),
    'TRANSP:TRANSPARENT',
    ...(event.alarms ?? []).flatMap((alarm) => [
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(event.title)}`,
      `TRIGGER:${alarmTrigger(alarm)}`,
      'END:VALARM',
    ]),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/**
 * Evento del fin del plazo de un trámite, o `null` si no tiene plazo. El UID depende del trámite y de
 * la fecha: si cambia el plazo, es otro evento.
 */
export function deadlineCalendarEvent(
  procedure: Pick<ProcedureDto, 'id' | 'kind' | 'deadline' | 'position'>,
  url: string,
): CalendarEvent | null {
  if (!procedure.deadline) return null;
  const { code, title } = procedure.position;
  const label = PROCEDURE_KIND_INFO[procedure.kind].label;
  return {
    uid: `${procedure.id}-${procedure.deadline}@docunex`,
    date: procedure.deadline,
    title: `Plazo: ${label} — ${code}`,
    description: [
      `Último día para presentar: ${label.toLowerCase()}, plaza ${code}${title ? ` (${title})` : ''}.`,
      'El plazo se cuenta en días hábiles: compruébalo en la convocatoria.',
      `Ábrelo en DocUNEx: ${url}`,
    ].join('\n'),
    url,
    alarms: [...DEADLINE_ALARMS],
  };
}

/** Nombre del fichero `.ics` del plazo: `plazo-IN123456.ics`. */
export function deadlineIcsFilename(procedure: Pick<ProcedureDto, 'position'>): string {
  const code = procedure.position.code.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '');
  return `plazo-${code || 'tramite'}.ics`;
}
