import { describe, expect, it } from 'vitest';
import { formatIban, isValidIban, normalizeIban, spanishIbanParts } from './iban.js';
import {
  formatSocialSecurityNumber,
  isValidSocialSecurityNumber,
  normalizeSocialSecurityNumber,
} from './social-security.js';

describe('IBAN', () => {
  it('normaliza y da formato', () => {
    expect(normalizeIban('es91 2100-0418 4502 0005 1332')).toBe('ES9121000418450200051332');
    expect(formatIban('ES9121000418450200051332')).toBe('ES91 2100 0418 4502 0005 1332');
  });

  it.each(['ES9121000418450200051332', 'DE89370400440532013000', 'FR1420041010050500013M02606'])(
    '%s es válido',
    (iban) => expect(isValidIban(iban)).toBe(true),
  );

  it.each(['ES9121000418450200051333', 'ES912100041845020005133', 'XX', ''])(
    '%s no es válido',
    (iban) => expect(isValidIban(iban)).toBe(false),
  );

  it('separa entidad, sucursal, DC y cuenta de un IBAN español', () => {
    expect(spanishIbanParts('ES91 2100 0418 4502 0005 1332')).toEqual({
      check: '91',
      bank: '2100',
      branch: '0418',
      control: '45',
      account: '0200051332',
    });
    expect(spanishIbanParts('DE89370400440532013000')).toBeNull();
  });
});

describe('Nº de la Seguridad Social', () => {
  it('normaliza y da formato', () => {
    expect(normalizeSocialSecurityNumber('28/12345678/40')).toBe('281234567840');
    expect(formatSocialSecurityNumber('281234567840')).toBe('28/12345678/40');
  });

  it('valida los dígitos de control', () => {
    // 2812345678 mod 97 = 40
    expect(isValidSocialSecurityNumber('281234567840')).toBe(true);
    expect(isValidSocialSecurityNumber('281234567841')).toBe(false);
    // Número < 10 000 000: (06 × 10 000 000 + 1234567) mod 97 = 19
    expect(isValidSocialSecurityNumber('060123456719')).toBe(true);
    expect(isValidSocialSecurityNumber('2812345678')).toBe(false);
  });
});
