import { parseEmailDomains, UEX_PCI_LISTING_URL } from '@docunex/shared';
import { z } from 'zod';

/** Variable opcional: vacía (`SMTP_URL=`) cuenta como no definida. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z.stringbool().default(false),
  STORAGE_DIR: z.string().min(1).default('./data/storage'),
  /** Página de convocatorias PCI de la UEx de la que se leen las plazas. */
  UEX_PCI_URL: z.url().default(UEX_PCI_LISTING_URL),
  /** Correo de soporte al que se avisará de cada mensaje de "¿Algo no funciona?" (opcional). */
  SUPPORT_EMAIL: z.preprocess((value) => (value === '' ? undefined : value), z.email().optional()),

  // --- Cuentas y acceso ---
  /** Dirección pública de la web, para los enlaces de los correos y el inicio de sesión único. */
  APP_URL: z
    .url()
    .default('http://localhost:5173')
    .transform((url) => url.replace(/\/+$/, '')),
  /** Servidor de correo (`smtp://usuario:clave@servidor:587`). Sin él, los correos solo se registran. */
  SMTP_URL: optional(z.string()),
  MAIL_FROM: z.string().min(1).default('DocUNEx <no-responder@localhost>'),
  /** Dominios exactos con los que se puede crear una cuenta, separados por comas. */
  ALLOWED_EMAIL_DOMAINS: z
    .string()
    .default('unex.es,alumnos.unex.es')
    .transform(parseEmailDomains)
    .refine((domains) => domains.length > 0, 'Indica al menos un dominio'),
  /** Correo de contacto para la privacidad que muestra el aviso de privacidad. */
  PRIVACY_CONTACT: optional(z.string()),
  /** Valor de `trust proxy` de Express si la API está detrás de un proxy inverso (p. ej. `1`). */
  TRUST_PROXY: optional(z.string()),
  /** Inicio de sesión único con OpenID Connect: se activa si están el emisor y el cliente. */
  OIDC_ISSUER: optional(z.url()),
  OIDC_CLIENT_ID: optional(z.string()),
  OIDC_CLIENT_SECRET: optional(z.string()),
  OIDC_LABEL: z.string().min(1).default('Entrar con tu cuenta de la UEx'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Configuración no válida:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
