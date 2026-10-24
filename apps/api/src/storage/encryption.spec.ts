import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import {
  createDecryptStream,
  decrypt,
  encrypt,
  encryptionKeyId,
  HEADER_SIZE,
  isEncrypted,
  parseStorageKey,
  plaintextSize,
  StorageDecryptionError,
  StorageKeyring,
} from './encryption.js';

const newKey = () => parseStorageKey(randomBytes(32).toString('base64'));
const key = newKey();
const keys = new StorageKeyring(key);
/** Trozos de 1 KiB para probar los límites entre trozos con ficheros pequeños. */
const SMALL_CHUNKS = 10;

/** Descifra en streaming, entregando los datos en pedazos del tamaño indicado. */
function decryptStream(data: Buffer, keyring: StorageKeyring, pieceSize = 333): Promise<Buffer> {
  const pieces: Buffer[] = [];
  for (let offset = 0; offset < data.length; offset += pieceSize) {
    pieces.push(data.subarray(offset, offset + pieceSize));
  }
  return buffer(Readable.from(pieces).pipe(createDecryptStream(keyring)));
}

describe('cifrado del almacén', () => {
  it.each([0, 1, 1023, 1024, 1025, 4096, 5000])(
    'cifra y descifra %i bytes (entero y en streaming)',
    async (size) => {
      const plain = randomBytes(size);
      const sealed = encrypt(plain, key, SMALL_CHUNKS);
      expect(isEncrypted(sealed)).toBe(true);
      if (size >= 64) expect(sealed.includes(plain.subarray(0, 64))).toBe(false);
      expect(decrypt(sealed, keys).equals(plain)).toBe(true);
      expect((await decryptStream(sealed, keys)).equals(plain)).toBe(true);
      expect(plaintextSize(sealed, sealed.length)).toBe(size);
    },
  );

  it('usa trozos de 64 KiB por defecto', () => {
    const plain = randomBytes(200_000);
    const sealed = encrypt(plain, key);
    expect(sealed.length).toBe(HEADER_SIZE + plain.length + 4 * 16);
    expect(plaintextSize(sealed, sealed.length)).toBe(plain.length);
    expect(decrypt(sealed, keys).equals(plain)).toBe(true);
  });

  it('cifra igual dos veces el mismo contenido de forma distinta (sal aleatoria)', () => {
    const plain = Buffer.from('mismo contenido');
    expect(encrypt(plain, key).equals(encrypt(plain, key))).toBe(false);
  });

  it('lee tal cual los ficheros antiguos sin cifrar', async () => {
    const legacy = Buffer.from('%PDF-1.7 fichero antiguo');
    expect(isEncrypted(legacy)).toBe(false);
    expect(encryptionKeyId(legacy)).toBeNull();
    expect(decrypt(legacy, keys)).toBe(legacy);
    // Sin clave configurada también.
    expect(decrypt(legacy, new StorageKeyring(null))).toBe(legacy);
    // El stream de descifrado solo se usa con ficheros cifrados.
    await expect(decryptStream(legacy, keys)).rejects.toThrow('no está cifrado');
  });

  describe('detecta manipulaciones', () => {
    const plain = randomBytes(3000);
    const sealed = encrypt(plain, key, SMALL_CHUNKS);
    const tampered = (change: (copy: Buffer) => Buffer) => change(Buffer.from(sealed));

    it.each([
      ['un byte del contenido', (copy: Buffer) => ((copy[HEADER_SIZE + 100]! ^= 1), copy)],
      ['un byte de la etiqueta', (copy: Buffer) => ((copy[copy.length - 1]! ^= 1), copy)],
      ['la sal de la cabecera', (copy: Buffer) => ((copy[20]! ^= 1), copy)],
      ['el tamaño de trozo de la cabecera', (copy: Buffer) => ((copy[7] = 11), copy)],
      ['el último trozo eliminado', (copy: Buffer) => copy.subarray(0, HEADER_SIZE + 2 * 1040)],
      ['el final truncado', (copy: Buffer) => copy.subarray(0, copy.length - 5)],
      [
        'dos trozos intercambiados',
        (copy: Buffer) =>
          Buffer.concat([
            copy.subarray(0, HEADER_SIZE),
            copy.subarray(HEADER_SIZE + 1040, HEADER_SIZE + 2080),
            copy.subarray(HEADER_SIZE, HEADER_SIZE + 1040),
            copy.subarray(HEADER_SIZE + 2080),
          ]),
      ],
    ])('%s', async (_name, change) => {
      const data = tampered(change);
      expect(() => decrypt(data, keys)).toThrow(StorageDecryptionError);
      await expect(decryptStream(data, keys)).rejects.toThrow(StorageDecryptionError);
    });
  });

  it('no descifra con otra clave', async () => {
    const sealed = encrypt(Buffer.from('datos personales'), key);
    const other = new StorageKeyring(newKey());
    expect(() => decrypt(sealed, other)).toThrow('clave que no está configurada');
    await expect(decryptStream(sealed, other)).rejects.toThrow(StorageDecryptionError);
    expect(() => decrypt(sealed, new StorageKeyring(null))).toThrow('STORAGE_ENCRYPTION_KEY');
  });

  it('una clave distinta con el mismo identificador no descifra', () => {
    const sealed = encrypt(Buffer.from('datos personales'), key);
    const impostor = { id: key.id, secret: randomBytes(32) };
    expect(() => decrypt(sealed, new StorageKeyring(impostor))).toThrow('dañado');
  });

  it('lee con las claves anteriores durante una rotación', () => {
    const old = newKey();
    const sealed = encrypt(Buffer.from('cifrado con la clave anterior'), old);
    expect(encryptionKeyId(sealed)?.equals(old.id)).toBe(true);
    const rotated = new StorageKeyring(newKey(), [old]);
    expect(decrypt(sealed, rotated).toString()).toBe('cifrado con la clave anterior');
  });

  it('rechaza claves que no son de 32 bytes', () => {
    expect(() => parseStorageKey(randomBytes(16).toString('base64'))).toThrow('32 bytes');
  });
});
