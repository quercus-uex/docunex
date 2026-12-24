import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Correo electrónico no válido'));

export const PASSWORD_MIN_LENGTH = 10;
/** argon2 acepta cualquier longitud, pero no tiene sentido hashear megas de texto. */
export const PASSWORD_MAX_LENGTH = 256;

/** Política de contraseñas, la misma en la web, la API y la consola. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`)
  .max(
    PASSWORD_MAX_LENGTH,
    `La contraseña no puede tener más de ${PASSWORD_MAX_LENGTH} caracteres`,
  );

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Introduce la contraseña').max(PASSWORD_MAX_LENGTH),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;

/** Para pedir el enlace de recuperación o reenviar el de confirmación. */
export const emailOnlySchema = z.object({ email: emailSchema });

export type EmailOnlyInput = z.infer<typeof emailOnlySchema>;

/** Token de un enlace enviado por correo. */
export const tokenSchema = z.string().trim().min(1, 'Falta el código del enlace').max(200);

/**
 * Confirmación del correo: el enlace (prueba que se lee el buzón) y la contraseña elegida al crear la
 * cuenta (prueba que quien confirma es quien la creó).
 */
export const verifyEmailSchema = z.object({
  token: tokenSchema,
  password: z.string().min(1, 'Introduce la contraseña').max(PASSWORD_MAX_LENGTH),
});

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const resetPasswordSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Introduce tu contraseña actual').max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * Confirmación para borrar la cuenta: la contraseña o, si se entra solo con la cuenta de la UEx
 * (sin contraseña en DocUNEx), el propio correo.
 */
export const deleteAccountSchema = z.object({
  confirmation: z.string().trim().min(1, 'Escribe la confirmación').max(PASSWORD_MAX_LENGTH),
});

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

/** Usuario autenticado tal como lo expone la API. */
export interface SessionUser {
  id: string;
  email: string;
}

/** Datos de la cuenta para la página «Tu cuenta». */
export interface AccountDto {
  email: string;
  createdAt: string;
  /** Si tiene contraseña en DocUNEx (las cuentas creadas con la UEx pueden no tenerla). */
  hasPassword: boolean;
  /** Si está vinculada a la cuenta de la UEx (inicio de sesión único). */
  hasSso: boolean;
}

/** Configuración pública del acceso (`GET /api/auth/providers`). */
export interface AuthProvidersDto {
  /** Inicio de sesión único con la cuenta de la UEx (OpenID Connect), si está activado. */
  sso: { label: string; url: string } | null;
  /** Dominios de correo con los que se puede crear una cuenta (`unex.es`…). */
  allowedEmailDomains: string[];
  /** Correo de contacto para la privacidad, si se ha configurado. */
  privacyContact: string | null;
  /** Correo de soporte (`SUPPORT_EMAIL`), para quien no puede entrar; si se ha configurado. */
  supportContact: string | null;
}

/** Código de error del login cuando el correo aún no se ha confirmado. */
export const EMAIL_NOT_VERIFIED = 'email_not_verified';

/** Código de error al confirmar el correo con una contraseña que no es la de la cuenta. */
export const VERIFY_WRONG_PASSWORD = 'verify_wrong_password';

/** Lista de dominios separada por comas, normalizada (`"UNEX.es, alumnos.unex.es"`). */
export function parseEmailDomains(list: string): string[] {
  return list
    .split(',')
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
    .filter((domain) => domain.length > 0);
}

/**
 * Si el dominio del correo es exactamente uno de los permitidos. Los subdominios no se aceptan
 * salvo que estén en la lista (`alumnos.unex.es` no entra por `unex.es`).
 */
export function isEmailDomainAllowed(email: string, domains: readonly string[]): boolean {
  const at = email.lastIndexOf('@');
  if (at < 0) return false;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  return domains.includes(domain);
}

/** Texto para la interfaz: «@unex.es o @alumnos.unex.es». */
export function formatEmailDomains(domains: readonly string[]): string {
  const items = domains.map((domain) => `@${domain}`);
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} o ${items.at(-1)}`;
}
