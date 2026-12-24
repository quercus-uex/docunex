import type { Env } from './env.js';

/**
 * Papel del proceso (`PROCESS_ROLE`). En desarrollo, uno solo hace de todo (`all`); en producción se
 * puede separar la API (`api`, solo HTTP: encola los trabajos) de los procesos `worker` (solo los
 * trabajos: OCR, normalización y generación), para que el trabajo pesado no frene la web.
 */
export type ProcessRole = Env['PROCESS_ROLE'];

/** ¿Atiende peticiones HTTP? */
export function servesHttp(role: ProcessRole): boolean {
  return role !== 'worker';
}

/** ¿Procesa los trabajos en segundo plano (y las tareas de arranque sobre los datos)? */
export function runsJobs(role: ProcessRole): boolean {
  return role !== 'api';
}
