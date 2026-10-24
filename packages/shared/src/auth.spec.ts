import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  formatEmailDomains,
  isEmailDomainAllowed,
  loginSchema,
  parseEmailDomains,
  passwordSchema,
  registerSchema,
} from './auth.js';

describe('loginSchema', () => {
  it('normaliza el correo a minúsculas y sin espacios', () => {
    const result = loginSchema.parse({ email: '  Ana@Example.COM ', password: 'x' });
    expect(result.email).toBe('ana@example.com');
  });

  it('rechaza correos no válidos', () => {
    const result = loginSchema.safeParse({ email: 'no-es-un-correo', password: 'x' });
    expect(result.success).toBe(false);
  });

  it('exige contraseña', () => {
    const result = loginSchema.safeParse({ email: 'ana@example.com', password: '' });
    expect(result.success).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('exige al menos 10 caracteres', () => {
    expect(passwordSchema.safeParse('corta').success).toBe(false);
    expect(passwordSchema.safeParse('123456789').success).toBe(false);
    expect(passwordSchema.safeParse('1234567890').success).toBe(true);
    expect(passwordSchema.safeParse('suficientemente-larga').success).toBe(true);
  });

  it('rechaza contraseñas desmesuradas', () => {
    expect(passwordSchema.safeParse('x'.repeat(257)).success).toBe(false);
  });

  it('se aplica al registro y al cambio de contraseña', () => {
    expect(registerSchema.safeParse({ email: 'ana@unex.es', password: 'corta' }).success).toBe(
      false,
    );
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'x', newPassword: 'corta' }).success,
    ).toBe(false);
  });
});

describe('dominios de correo', () => {
  const domains = parseEmailDomains(' UNEX.es, @alumnos.unex.es ,, ');

  it('normaliza la lista', () => {
    expect(domains).toEqual(['unex.es', 'alumnos.unex.es']);
  });

  it('acepta solo los dominios exactos de la lista', () => {
    expect(isEmailDomainAllowed('ana@unex.es', domains)).toBe(true);
    expect(isEmailDomainAllowed('ana@ALUMNOS.unex.es', domains)).toBe(true);
    expect(isEmailDomainAllowed('ana@otro.unex.es', domains)).toBe(false);
    expect(isEmailDomainAllowed('ana@unex.es.example.com', domains)).toBe(false);
    expect(isEmailDomainAllowed('ana@gmail.com', domains)).toBe(false);
    expect(isEmailDomainAllowed('sin-arroba', domains)).toBe(false);
  });

  it('formatea la lista para la interfaz', () => {
    expect(formatEmailDomains(domains)).toBe('@unex.es o @alumnos.unex.es');
    expect(formatEmailDomains(['unex.es'])).toBe('@unex.es');
    expect(formatEmailDomains(['a.es', 'b.es', 'c.es'])).toBe('@a.es, @b.es o @c.es');
  });
});
