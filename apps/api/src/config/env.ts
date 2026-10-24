import { parseEmailDomains, UEX_PCI_LISTING_URL } from '@docunex/shared';
import { z } from 'zod';

/** Variable opcional: vacía (`SMTP_URL=`) cuenta como no definida. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
/** Clave de 32 bytes en base64 (`openssl rand -base64 32`). */
const base64Key = z
  .string()
  .trim()
  .refine(
    (value) => /^[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.from(value, 'base64').length === 32,
    'debe ser una clave de 32 bytes en base64 (genera una con: openssl rand -base64 32)',
  );

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(7),
  /** Por defecto, true en producción. */
  COOKIE_SECURE: z.stringbool().optional(),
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
  /** Cifrado de los ficheros guardados. Obligatoria en producción. */
  STORAGE_ENCRYPTION_KEY: base64Key.optional(),
  /** Claves anteriores (separadas por comas), solo para leer durante una rotación. */
  STORAGE_ENCRYPTION_KEY_PREVIOUS: z
    .string()
    .optional()
    .refine(
      (value) =>
        (value ?? '')
          .split(',')
          .map((key) => key.trim())
          .filter(Boolean)
          .every((key) => base64Key.safeParse(key).success),
      'debe ser una lista de claves de 32 bytes en base64 separadas por comas',
    ),
  /** `api`: solo HTTP; `worker`: solo los trabajos en segundo plano; `all`: ambos. */
  PROCESS_ROLE: z.enum(['all', 'api', 'worker']).default('all'),
  /** Expedientes que genera a la vez cada proceso (cada uno puede ocupar varios cientos de MB). */
  GENERATION_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(1),
  /** Documentos que normaliza y analiza a la vez cada proceso. */
  DOCUMENT_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  /** Aplicación web compilada que sirve la API. Por defecto, `apps/web/dist` en producción. */
  WEB_DIST_DIR: z.string().min(1).optional(),
});

export type Env = Omit<z.infer<typeof envSchema>, 'COOKIE_SECURE'> & { COOKIE_SECURE: boolean };

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Configuración no válida:\n${z.prettifyError(result.error)}`);
  }
  const env = result.data;
  const production = env.NODE_ENV === 'production';
  if (production && !env.STORAGE_ENCRYPTION_KEY) {
    throw new Error(
      'Configuración no válida:\n✖ STORAGE_ENCRYPTION_KEY es obligatoria en producción',
    );
  }
  return { ...env, COOKIE_SECURE: env.COOKIE_SECURE ?? production };
}
