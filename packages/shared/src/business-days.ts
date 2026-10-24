/**
 * Plazos en días hábiles (art. 30.2 de la Ley 39/2015): no cuentan los sábados, los domingos ni los
 * festivos. Se tienen en cuenta los festivos nacionales de fecha fija, Jueves y Viernes Santo y el Día
 * de Extremadura (8 de septiembre). No se conocen los traslados de festivos que caen en domingo ni los
 * festivos locales, así que el resultado es una estimación que el usuario debe poder corregir.
 */

/** Festivos de fecha fija (`MM-DD`). */
const FIXED_HOLIDAYS = [
  '01-01', // Año Nuevo
  '01-06', // Epifanía del Señor
  '05-01', // Fiesta del Trabajo
  '08-15', // Asunción de la Virgen
  '09-08', // Día de Extremadura
  '10-12', // Fiesta Nacional de España
  '11-01', // Todos los Santos
  '12-06', // Día de la Constitución
  '12-08', // Inmaculada Concepción
  '12-25', // Natividad del Señor
];

/** Domingo de Pascua (algoritmo de Meeus/Jones/Butcher), en UTC. */
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/** Festivos de un año (ISO), según las reglas de arriba. */
export function holidays(year: number): Set<string> {
  const easter = easterSunday(year);
  return new Set([
    ...FIXED_HOLIDAYS.map((day) => `${year}-${day}`),
    toIso(addDays(easter, -3)), // Jueves Santo
    toIso(addDays(easter, -2)), // Viernes Santo
  ]);
}

/** Si una fecha ISO es día hábil. */
export function isBusinessDay(iso: string): boolean {
  const date = new Date(`${iso}T00:00:00Z`);
  const weekday = date.getUTCDay();
  return weekday !== 0 && weekday !== 6 && !holidays(date.getUTCFullYear()).has(iso);
}

/**
 * Último día de un plazo de `days` días hábiles que empieza a contar el día siguiente a `from` (p. ej.
 * la publicación de un acta).
 */
export function businessDaysDeadline(from: string, days: number): string {
  let date = new Date(`${from}T00:00:00Z`);
  let remaining = days;
  while (remaining > 0) {
    date = addDays(date, 1);
    if (isBusinessDay(toIso(date))) remaining -= 1;
  }
  return toIso(date);
}

/** Días hábiles que quedan desde `today` (sin contarlo) hasta `deadline` (incluido). */
export function businessDaysLeft(today: string, deadline: string): number {
  if (deadline <= today) return 0;
  let count = 0;
  for (
    let date = addDays(new Date(`${today}T00:00:00Z`), 1);
    toIso(date) <= deadline;
    date = addDays(date, 1)
  ) {
    if (isBusinessDay(toIso(date))) count += 1;
  }
  return count;
}
