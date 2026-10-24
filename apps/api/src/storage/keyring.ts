import type { Env } from '../config/env.js';
import { parseStorageKey, StorageKeyring } from './encryption.js';

type KeyEnv = Pick<Env, 'STORAGE_ENCRYPTION_KEY' | 'STORAGE_ENCRYPTION_KEY_PREVIOUS'>;

/**
 * Claves de cifrado del almacén según la configuración: `STORAGE_ENCRYPTION_KEY` (la actual) y
 * `STORAGE_ENCRYPTION_KEY_PREVIOUS` (claves anteriores separadas por comas, solo para leer).
 */
export function keyringFromEnv(env: KeyEnv): StorageKeyring {
  const previous = (env.STORAGE_ENCRYPTION_KEY_PREVIOUS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map(parseStorageKey);
  return new StorageKeyring(
    env.STORAGE_ENCRYPTION_KEY ? parseStorageKey(env.STORAGE_ENCRYPTION_KEY) : null,
    previous,
  );
}
