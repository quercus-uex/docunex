/** Quita espacios y guiones y pasa a mayúsculas: `es91 2100-0418…` → `ES912100…`. */
export function normalizeIban(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

/** Longitud del IBAN español (`ES` + 2 dígitos de control + 20 de la cuenta). */
const SPANISH_IBAN_LENGTH = 24;

/** Valida un IBAN ya normalizado: formato, longitud (si es español) y dígitos de control (ISO 13616). */
export function isValidIban(value: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value)) return false;
  if (value.startsWith('ES') && value.length !== SPANISH_IBAN_LENGTH) return false;
  const rearranged = value.slice(4) + value.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const digits = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/** En grupos de cuatro, como se escribe en papel: `ES91 2100 0418 4502 0005 1332`. */
export function formatIban(value: string): string {
  return normalizeIban(value).replace(/(.{4})(?=.)/g, '$1 ');
}

/** Partes de un IBAN español tal como las piden los impresos: entidad, sucursal, DC y cuenta. */
export function spanishIbanParts(value: string): {
  check: string;
  bank: string;
  branch: string;
  control: string;
  account: string;
} | null {
  const iban = normalizeIban(value);
  if (!iban.startsWith('ES') || iban.length !== SPANISH_IBAN_LENGTH) return null;
  return {
    check: iban.slice(2, 4),
    bank: iban.slice(4, 8),
    branch: iban.slice(8, 12),
    control: iban.slice(12, 14),
    account: iban.slice(14),
  };
}
