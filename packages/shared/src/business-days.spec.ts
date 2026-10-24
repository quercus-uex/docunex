import { describe, expect, it } from 'vitest';
import {
  businessDaysDeadline,
  businessDaysLeft,
  holidays,
  isBusinessDay,
} from './business-days.js';

describe('días hábiles', () => {
  it('calcula la Semana Santa de cada año', () => {
    expect(holidays(2026)).toContain('2026-04-02');
    expect(holidays(2026)).toContain('2026-04-03');
    expect(holidays(2027)).toContain('2027-03-25');
    expect(holidays(2027)).toContain('2027-03-26');
  });

  it('no cuenta fines de semana ni festivos', () => {
    expect(isBusinessDay('2026-10-21')).toBe(true); // miércoles
    expect(isBusinessDay('2026-10-24')).toBe(false); // sábado
    expect(isBusinessDay('2026-10-12')).toBe(false); // Fiesta Nacional
    expect(isBusinessDay('2026-09-08')).toBe(false); // Día de Extremadura
  });

  it('cuenta el plazo desde el día siguiente', () => {
    // Acta publicada el miércoles 21/10/2026: del jueves 22 al miércoles 4/11, saltando el 1 de
    // noviembre (domingo) y los fines de semana.
    expect(businessDaysDeadline('2026-10-21', 10)).toBe('2026-11-04');
    // Publicada un viernes antes de la Fiesta Nacional: el lunes 12 no cuenta.
    expect(businessDaysDeadline('2026-10-09', 1)).toBe('2026-10-13');
  });

  it('cuenta los días hábiles que quedan', () => {
    expect(businessDaysLeft('2026-10-21', '2026-11-04')).toBe(10);
    expect(businessDaysLeft('2026-11-04', '2026-11-04')).toBe(0);
    expect(businessDaysLeft('2026-11-05', '2026-11-04')).toBe(0);
  });
});
