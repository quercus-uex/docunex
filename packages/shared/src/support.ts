import { z } from 'zod';

/** Longitud máxima de un mensaje de "¿Algo no funciona?". */
export const FEEDBACK_MAX_LENGTH = 4000;

/** Mensajes que puede enviar un usuario por hora. */
export const FEEDBACK_MAX_PER_HOUR = 10;

/**
 * Cuerpo de `POST /feedback`. La página y la versión las añade la web; el navegador (user agent) lo
 * toma la API de la petición.
 */
export const feedbackInputSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Cuéntanos qué ha pasado')
    .max(FEEDBACK_MAX_LENGTH, `Máximo ${FEEDBACK_MAX_LENGTH} caracteres`),
  /** Ruta de la web en la que estaba (`/tramites/…`). */
  route: z.string().trim().max(500).nullable().default(null),
  appVersion: z.string().trim().max(100).nullable().default(null),
  /** Acepta que le respondan a su correo. */
  contactOk: z.boolean().default(false),
});

export type FeedbackInput = z.input<typeof feedbackInputSchema>;

/** Preferencias de la interfaz que se guardan por usuario. */
export interface PreferencesDto {
  /** Ha cerrado la bienvenida de Inicio ("No volver a mostrar"). */
  welcomeDismissed: boolean;
}

/** Cuerpo de `PATCH /preferences`. */
export const updatePreferencesSchema = z
  .object({
    welcomeDismissed: z.boolean(),
  })
  .partial();

export type UpdatePreferencesInput = z.input<typeof updatePreferencesSchema>;
