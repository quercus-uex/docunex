import { randomUUID } from 'node:crypto';
import { readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { decrypt, encrypt, encryptionKeyId, type StorageKeyring } from './encryption.js';

export interface EncryptFilesResult {
  /** Estaban en claro y se han cifrado. */
  encrypted: number;
  /** Estaban cifrados con una clave anterior y se han vuelto a cifrar con la actual. */
  reencrypted: number;
  /** Ya estaban cifrados con la clave actual. */
  unchanged: number;
  /** No se han podido leer o han cambiado mientras tanto (se reintentan en la siguiente pasada). */
  failed: { file: string; error: string }[];
}

/**
 * Cifra con la clave actual todos los ficheros de un directorio de almacenamiento: los que estaban en
 * claro (anteriores al cifrado) y los cifrados con una clave anterior (rotación). Se puede repetir
 * sin riesgo: lo que ya está cifrado con la clave actual no se toca. Cada fichero se sustituye de
 * forma atómica, así que se puede ejecutar con la aplicación en marcha.
 */
export async function encryptFiles(
  root: string,
  keys: StorageKeyring,
  { dryRun = false } = {},
): Promise<EncryptFilesResult> {
  const current = keys.current;
  if (!current) throw new Error('Falta STORAGE_ENCRYPTION_KEY');
  const result: EncryptFilesResult = { encrypted: 0, reencrypted: 0, unchanged: 0, failed: [] };

  for (const file of await listFiles(root)) {
    try {
      const before = await stat(file);
      const data = await readFile(file);
      const keyId = encryptionKeyId(data);
      if (keyId?.equals(current.id)) {
        result.unchanged++;
        continue;
      }
      // Con una clave anterior: se descifra (comprobando que está íntegro) y se cifra con la actual.
      const plain = keyId ? decrypt(data, keys) : data;
      if (!dryRun) {
        const temporary = `${file}.${randomUUID()}.tmp`;
        await writeFile(temporary, encrypt(plain, current));
        // Si la aplicación lo ha cambiado mientras tanto, no se pisa su versión.
        const after = await stat(file);
        if (after.mtimeMs !== before.mtimeMs || after.size !== before.size) {
          await rm(temporary, { force: true });
          throw new Error('ha cambiado durante el proceso');
        }
        await rename(temporary, file);
      }
      if (keyId) result.reencrypted++;
      else result.encrypted++;
    } catch (error) {
      result.failed.push({ file: path.relative(root, file), error: (error as Error).message });
    }
  }
  return result;
}

async function listFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    },
  );
  return entries
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.tmp'))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}
