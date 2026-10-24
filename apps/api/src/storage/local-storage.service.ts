import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream';
import type { Env } from '../config/env.js';
import {
  createDecryptStream,
  decrypt,
  encrypt,
  HEADER_SIZE,
  isEncrypted,
  plaintextSize,
  type StorageKeyring,
} from './encryption.js';
import { keyringFromEnv } from './keyring.js';
import { StorageService } from './storage.service.js';

const KEY_PATTERN = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9]+)?(\/[A-Za-z0-9_-]+(\.[A-Za-z0-9]+)?)*$/;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ficheros en disco bajo `STORAGE_DIR`. Si hay `STORAGE_ENCRYPTION_KEY`, se cifran al guardarlos
 * (ver `encryption.ts`); los ficheros antiguos sin cifrar se siguen leyendo.
 */
@Injectable()
export class LocalStorageService extends StorageService {
  private readonly root: string;
  private readonly keys: StorageKeyring;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.root = path.resolve(config.get('STORAGE_DIR', { infer: true }));
    this.keys = keyringFromEnv({
      STORAGE_ENCRYPTION_KEY: config.get('STORAGE_ENCRYPTION_KEY', { infer: true }),
      STORAGE_ENCRYPTION_KEY_PREVIOUS: config.get('STORAGE_ENCRYPTION_KEY_PREVIOUS', {
        infer: true,
      }),
    });
  }

  async put(key: string, data: Uint8Array): Promise<void> {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    // Escritura atómica: un fichero a medias nunca queda con el nombre definitivo.
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, this.keys.current ? encrypt(data, this.keys.current) : data);
      await rename(temporary, target);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async read(key: string): Promise<Buffer> {
    return decrypt(await readFile(this.resolve(key)), this.keys);
  }

  async stream(key: string) {
    // Un único descriptor para la cabecera, el tamaño y el contenido: si el fichero se sustituye
    // entretanto (p. ej. al cifrarlo), se lee entero el que se abrió.
    const handle = await open(this.resolve(key));
    try {
      const { size } = await handle.stat();
      const header = Buffer.alloc(Math.min(HEADER_SIZE, size));
      await handle.read(header, 0, header.length, 0);
      if (!isEncrypted(header)) return { stream: handle.createReadStream({ start: 0 }), size };
      const plainSize = plaintextSize(header, size);
      const source = handle.createReadStream({ start: 0 });
      return {
        // Los errores (fichero manipulado, clave equivocada) llegan al último stream.
        stream: pipeline(source, createDecryptStream(this.keys), () => undefined),
        size: plainSize,
      };
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  async deleteUserFiles(userId: string): Promise<void> {
    // Solo un UUID: nada de rutas ni de borrar el directorio raíz por error.
    if (!UUID_PATTERN.test(userId)) throw new Error(`Usuario no válido: ${userId}`);
    await rm(path.join(this.root, userId), { recursive: true, force: true });
  }

  private resolve(key: string): string {
    if (!KEY_PATTERN.test(key)) {
      throw new Error(`Clave de almacenamiento no válida: ${key}`);
    }
    return path.join(this.root, key);
  }
}
