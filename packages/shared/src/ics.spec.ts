import { describe, expect, it } from 'vitest';
import {
  alarmTrigger,
  buildIcs,
  deadlineCalendarEvent,
  deadlineIcsFilename,
  escapeIcsText,
  foldIcsLine,
  utf8Length,
} from './ics.js';

const procedure = {
  id: '6f1c2b8e-1a2b-4c3d-8e9f-0123456789ab',
  kind: 'contract_formalization' as const,
  deadline: '2026-11-04',
  position: {
    id: 'p1',
    code: 'IN123/2026',
    title: 'Investigador; apoyo, laboratorio',
    resolutionDate: null,
    deadline: null,
    area: null,
    department: null,
    center: null,
  },
};

/** Desdobla las líneas plegadas (RFC 5545, 3.1). */
function unfold(ics: string): string[] {
  return ics.replace(/\r\n /g, '').split('\r\n');
}

describe('calendario (.ics)', () => {
  it('escapa los caracteres especiales de los textos', () => {
    expect(escapeIcsText('a\\b; c, d\ne')).toBe('a\\\\b\\; c\\, d\\ne');
    expect(escapeIcsText('línea\r\notra')).toBe('línea\\notra');
  });

  it('cuenta los octetos UTF-8', () => {
    expect(utf8Length('abc')).toBe(3);
    expect(utf8Length('ñ')).toBe(2);
    expect(utf8Length('—')).toBe(3);
    expect(utf8Length('📅')).toBe(4);
  });

  it('pliega las líneas largas en 75 octetos sin partir caracteres', () => {
    const line = `SUMMARY:${'Formalización del contrato — '.repeat(6)}`;
    const folded = foldIcsLine(line);
    for (const part of folded.split('\r\n')) {
      expect(utf8Length(part)).toBeLessThanOrEqual(75);
    }
    expect(
      folded
        .split('\r\n')
        .slice(1)
        .every((part) => part.startsWith(' ')),
    ).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    expect(foldIcsLine('CORTA')).toBe('CORTA');
  });

  it('calcula los disparadores de los avisos desde las 0:00 del día', () => {
    expect(alarmTrigger({ daysBefore: 3, hour: 9 })).toBe('-P2DT15H');
    expect(alarmTrigger({ daysBefore: 1, hour: 9 })).toBe('-PT15H');
    expect(alarmTrigger({ daysBefore: 2, hour: 0 })).toBe('-P2D');
  });

  it('genera un evento de día completo con el plazo del trámite y dos avisos', () => {
    const event = deadlineCalendarEvent(procedure, 'https://docunex.example/tramites/1')!;
    const ics = buildIcs(event, new Date('2026-10-24T10:15:30.123Z'));
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
    const lines = unfold(ics);
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(lines).toContain(`UID:${procedure.id}-2026-11-04@docunex`);
    expect(lines).toContain('DTSTAMP:20261024T101530Z');
    expect(lines).toContain('DTSTART;VALUE=DATE:20261104');
    expect(lines).toContain('DTEND;VALUE=DATE:20261105');
    expect(lines).toContain('SUMMARY:Plazo: Formalización del contrato — IN123/2026');
    expect(lines).toContain('URL:https://docunex.example/tramites/1');
    const description = lines.find((line) => line.startsWith('DESCRIPTION:Último'));
    expect(description).toContain('(Investigador\\; apoyo\\, laboratorio)');
    expect(description).toContain('\\nÁbrelo en DocUNEx: https://docunex.example/tramites/1');
    expect(lines.filter((line) => line === 'BEGIN:VALARM')).toHaveLength(2);
    expect(lines).toContain('TRIGGER:-P2DT15H');
    expect(lines).toContain('TRIGGER:-PT15H');
    expect(lines.at(-2)).toBe('END:VCALENDAR');
  });

  it('cruza el fin de mes y de año', () => {
    const event = deadlineCalendarEvent({ ...procedure, deadline: '2026-12-31' }, 'https://x')!;
    expect(unfold(buildIcs(event))).toContain('DTEND;VALUE=DATE:20270101');
  });

  it('mantiene el UID para el mismo trámite y plazo y lo cambia con otro plazo', () => {
    const a = deadlineCalendarEvent(procedure, 'https://x')!;
    const b = deadlineCalendarEvent(procedure, 'https://y')!;
    const c = deadlineCalendarEvent({ ...procedure, deadline: '2026-11-05' }, 'https://x')!;
    expect(a.uid).toBe(b.uid);
    expect(a.uid).not.toBe(c.uid);
  });

  it('no hay evento sin plazo', () => {
    expect(deadlineCalendarEvent({ ...procedure, deadline: null }, 'https://x')).toBeNull();
  });

  it('nombra el fichero con el código de la plaza', () => {
    expect(deadlineIcsFilename(procedure)).toBe('plazo-IN123-2026.ics');
  });
});
