import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { Transform, type TransformCallback } from 'node:stream';

/*
 * Cifrado de los ficheros guardados (AES-256-GCM por trozos, al estilo de la construcción STREAM).
 *
 * Formato (versión 1):
 *   cabecera (32 bytes) = "DUXENC" (6) · versión (1) · log2 del tamaño de trozo (1) ·
 *                         identificador de la clave (8) · sal (16)
 *   trozos              = [texto cifrado (≤ tamaño de trozo) · etiqueta GCM (16)]…
 *
 * Cada fichero usa su propia clave, derivada con HKDF-SHA256 de la clave maestra y la sal, así que el
 * nonce de cada trozo puede ser simplemente su número de orden. El nonce marca además el último trozo
 * y la cabecera va como datos asociados de todos: un fichero truncado, reordenado o con la cabecera
 * cambiada no se descifra. Al ir por trozos se puede servir un fichero descifrándolo sobre la marcha,
 * sin cargarlo entero en memoria, y su tamaño en claro se conoce sin leerlo (`plaintextSize`).
 *
 * Los ficheros sin la cabecera son ficheros anteriores al cifrado y se leen tal cual.
 */

const MAGIC = Buffer.from('DUXENC', 'ascii');
const VERSION = 1;
export const HEADER_SIZE = 32;
const TAG_SIZE = 16;
const KEY_ID_SIZE = 8;
const SALT_SIZE = 16;
/** 64 KiB: poca sobrecarga (16 bytes por trozo) y poca memoria al descifrar en streaming. */
const DEFAULT_CHUNK_LOG2 = 16;
const INFO = Buffer.from('docunex-storage-v1', 'ascii');

/** Error al descifrar: clave equivocada, fichero manipulado o corrupto. */
export class StorageDecryptionError extends Error {}

export interface StorageKey {
  /** Huella pública de la clave (no permite deducirla): indica con qué clave se cifró un fichero. */
  id: Buffer;
  secret: Buffer;
}

/** Lee una clave en base64 (32 bytes). */
export function parseStorageKey(base64: string): StorageKey {
  const secret = Buffer.from(base64.trim(), 'base64');
  if (secret.length !== 32) {
    throw new Error('La clave de cifrado debe ser de 32 bytes codificados en base64');
  }
  const id = createHash('sha256')
    .update('docunex-storage-key-id')
    .update(secret)
    .digest()
    .subarray(0, KEY_ID_SIZE);
  return { id, secret };
}

/** Las claves con las que se puede leer: la actual y, durante una rotación, las anteriores. */
export class StorageKeyring {
  constructor(
    /** Con la que se cifra lo nuevo. Sin ella los ficheros se guardan en claro. */
    readonly current: StorageKey | null,
    private readonly previous: StorageKey[] = [],
  ) {}

  find(id: Buffer): StorageKey | undefined {
    return [this.current, ...this.previous].find((key) => key && key.id.equals(id)) ?? undefined;
  }
}

interface Header {
  raw: Buffer;
  chunkSize: number;
  keyId: Buffer;
  salt: Buffer;
}

/** ¿Empieza por la cabecera de un fichero cifrado? */
export function isEncrypted(data: Uint8Array): boolean {
  return data.length >= MAGIC.length && Buffer.from(data.buffer, data.byteOffset, 6).equals(MAGIC);
}

/** El identificador de la clave con la que está cifrado, o null si está en claro. */
export function encryptionKeyId(data: Uint8Array): Buffer | null {
  return isEncrypted(data) ? parseHeader(data).keyId : null;
}

function parseHeader(data: Uint8Array): Header {
  if (data.length < HEADER_SIZE) throw new StorageDecryptionError('Fichero cifrado incompleto');
  const raw = Buffer.from(data.subarray(0, HEADER_SIZE));
  if (raw[6] !== VERSION) {
    throw new StorageDecryptionError(`Versión de cifrado desconocida: ${raw[6]}`);
  }
  const chunkLog2 = raw[7]!;
  if (chunkLog2 < 10 || chunkLog2 > 24) {
    throw new StorageDecryptionError('Cabecera de cifrado no válida');
  }
  return {
    raw,
    chunkSize: 2 ** chunkLog2,
    keyId: raw.subarray(8, 8 + KEY_ID_SIZE),
    salt: raw.subarray(8 + KEY_ID_SIZE, HEADER_SIZE),
  };
}

function fileKey(master: StorageKey, salt: Buffer): Buffer {
  return Buffer.from(hkdfSync('sha256', master.secret, salt, INFO, 32));
}

function nonce(index: number, last: boolean): Buffer {
  const value = Buffer.alloc(12);
  value.writeUInt32BE(index, 7);
  value[11] = last ? 1 : 0;
  return value;
}

/** Cifra un fichero completo. */
export function encrypt(data: Uint8Array, key: StorageKey, chunkLog2 = DEFAULT_CHUNK_LOG2): Buffer {
  const chunkSize = 2 ** chunkLog2;
  const header = Buffer.alloc(HEADER_SIZE);
  MAGIC.copy(header, 0);
  header[6] = VERSION;
  header[7] = chunkLog2;
  key.id.copy(header, 8);
  const salt = randomBytes(SALT_SIZE);
  salt.copy(header, 8 + KEY_ID_SIZE);
  const derived = fileKey(key, salt);

  const chunks = Math.max(1, Math.ceil(data.length / chunkSize));
  const parts: Buffer[] = [header];
  for (let index = 0; index < chunks; index++) {
    const cipher = createCipheriv('aes-256-gcm', derived, nonce(index, index === chunks - 1));
    cipher.setAAD(header);
    parts.push(cipher.update(data.subarray(index * chunkSize, (index + 1) * chunkSize)));
    parts.push(cipher.final(), cipher.getAuthTag());
  }
  return Buffer.concat(parts);
}

/** Descifra un fichero completo; si no tiene la cabecera, lo devuelve tal cual (fichero antiguo). */
export function decrypt(data: Buffer, keys: StorageKeyring): Buffer {
  if (!isEncrypted(data)) return data;
  const decryptor = new ChunkDecryptor(parseHeader(data), keys);
  const body = data.subarray(HEADER_SIZE);
  const stride = decryptor.stride;
  const parts: Buffer[] = [];
  let offset = 0;
  // El último trozo es lo que queda: entre 0 y un trozo completo de datos más la etiqueta.
  while (body.length - offset > stride) {
    parts.push(decryptor.chunk(body.subarray(offset, offset + stride), false));
    offset += stride;
  }
  parts.push(decryptor.chunk(body.subarray(offset), true));
  return Buffer.concat(parts);
}

/** Tamaño en claro de un fichero cifrado a partir de su cabecera y su tamaño en disco. */
export function plaintextSize(header: Uint8Array, fileSize: number): number {
  const { chunkSize } = parseHeader(header);
  const body = fileSize - HEADER_SIZE;
  const chunks = Math.ceil(body / (chunkSize + TAG_SIZE));
  return Math.max(0, body - chunks * TAG_SIZE);
}

/**
 * Transform que descifra un fichero cifrado leído desde su principio (cabecera incluida). Emite un
 * error si el fichero se ha manipulado o la clave no es la correcta.
 */
export function createDecryptStream(keys: StorageKeyring): Transform {
  let decryptor: ChunkDecryptor | undefined;
  let pending: Buffer = Buffer.alloc(0);

  return new Transform({
    transform(chunk: Buffer, _encoding, callback: TransformCallback) {
      try {
        pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk]);
        if (!decryptor) {
          if (pending.length >= MAGIC.length && !isEncrypted(pending)) {
            throw new StorageDecryptionError('El fichero no está cifrado');
          }
          if (pending.length < HEADER_SIZE) return callback();
          decryptor = new ChunkDecryptor(parseHeader(pending), keys);
          pending = pending.subarray(HEADER_SIZE);
        }
        // Se guarda siempre al menos un trozo: hasta el final no se sabe cuál es el último.
        while (pending.length > decryptor.stride) {
          this.push(decryptor.chunk(pending.subarray(0, decryptor.stride), false));
          pending = pending.subarray(decryptor.stride);
        }
        callback();
      } catch (error) {
        callback(error as Error);
      }
    },
    flush(callback: TransformCallback) {
      try {
        if (!decryptor) throw new StorageDecryptionError('Fichero cifrado incompleto');
        callback(null, decryptor.chunk(pending, true));
      } catch (error) {
        callback(error as Error);
      }
    },
  });
}

class ChunkDecryptor {
  private readonly key: Buffer;
  private index = 0;
  readonly stride: number;

  constructor(
    private readonly header: Header,
    keys: StorageKeyring,
  ) {
    const master = keys.find(header.keyId);
    if (!master) {
      throw new StorageDecryptionError(
        keys.current
          ? 'El fichero está cifrado con una clave que no está configurada'
          : 'El fichero está cifrado y no se ha configurado STORAGE_ENCRYPTION_KEY',
      );
    }
    this.key = fileKey(master, header.salt);
    this.stride = header.chunkSize + TAG_SIZE;
  }

  chunk(data: Buffer, last: boolean): Buffer {
    if (data.length < TAG_SIZE) throw new StorageDecryptionError('Fichero cifrado incompleto');
    const decipher = createDecipheriv('aes-256-gcm', this.key, nonce(this.index++, last));
    decipher.setAAD(this.header.raw);
    decipher.setAuthTag(data.subarray(data.length - TAG_SIZE));
    try {
      return Buffer.concat([
        decipher.update(data.subarray(0, data.length - TAG_SIZE)),
        decipher.final(),
      ]);
    } catch {
      throw new StorageDecryptionError(
        'No se ha podido descifrar el fichero: está dañado o la clave no es la correcta',
      );
    }
  }
}
