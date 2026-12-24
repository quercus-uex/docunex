/** Quita espacios, barras, puntos y guiones: `28/12345678/40` → `281234567840`. */
export function normalizeSocialSecurityNumber(value: string): string {
  return value.replace(/[\s/.-]/g, '');
}

/**
 * Valida un número de afiliación a la Seguridad Social ya normalizado: 2 dígitos de provincia, 8 del
 * número y 2 de control, que son el resto de dividir entre 97 la provincia seguida del número (si el
 * número es menor que 10 000 000, se le suma la provincia multiplicada por 10 000 000).
 */
export function isValidSocialSecurityNumber(value: string): boolean {
  const match = /^(\d{2})(\d{8})(\d{2})$/.exec(value);
  if (!match) return false;
  const [, province, number, control] = match as unknown as [string, string, string, string];
  const base =
    Number(number) < 10_000_000
      ? BigInt(Number(number) + Number(province) * 10_000_000)
      : BigInt(province + number);
  return base % 97n === BigInt(control);
}

/** `281234567840` → `28/12345678/40`. */
export function formatSocialSecurityNumber(value: string): string {
  const normalized = normalizeSocialSecurityNumber(value);
  const match = /^(\d{2})(\d{8})(\d{2})$/.exec(normalized);
  return match ? `${match[1]}/${match[2]}/${match[3]}` : value;
}
