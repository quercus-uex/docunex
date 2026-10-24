import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buffer, text } from 'node:stream/consumers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Env } from '../config/env.js';
import { encryptFiles } from './encrypt-files.js';
import { isEncrypted, parseStorageKey, StorageKeyring } from './encryption.js';
import { LocalStorageService } from './local-storage.service.js';

const KEY = randomBytes(32).toString('base64');

function storageFor(root: string, env: Partial<Env> = {}): LocalStorageService {
  const values: Partial<Env> = { STORAGE_DIR: root, ...env };
  const config = {
    get: (name: keyof Env) => values[name],
  } as unknown as ConfigService<Env, true>;
  return new LocalStorageService(config);
}

describe.each([
  ['sin cifrar', {}],
  ['cifrado', { STORAGE_ENCRYPTION_KEY: KEY }],
])('LocalStorageService (%s)', (_name, env: Partial<Env>) => {
  let root: string;
  let storage: LocalStorageService;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'docunex-storage-'));
    storage = storageFor(root, env);
  });

  afterAll(() => rm(root, { recursive: true, force: true }));

  it('guarda, lee y borra ficheros', async () => {
    const key = 'user-1/originals/abc.pdf';
    await storage.put(key, Buffer.from('hola'));
    expect((await storage.read(key)).toString()).toBe('hola');

    const { stream, size } = await storage.stream(key);
    expect(size).toBe(4);
    expect(await text(stream)).toBe('hola');

    await storage.delete(key);
    await expect(storage.read(key)).rejects.toThrow();
    await expect(storage.stream(key)).rejects.toThrow();
    await expect(storage.delete(key)).resolves.toBeUndefined();
  });

  it('sirve en streaming ficheros grandes con su tamaño real', async () => {
    const data = randomBytes(1_000_000);
    await storage.put('user-1/packages/p/0.pdf', data);
    const { stream, size } = await storage.stream('user-1/packages/p/0.pdf');
    expect(size).toBe(data.length);
    expect((await buffer(stream)).equals(data)).toBe(true);
  });

  it('no deja ficheros temporales', async () => {
    await storage.put('user-1/pdf/doc.pdf', Buffer.from('x'));
    expect(await readdir(path.join(root, 'user-1/pdf'))).toEqual(['doc.pdf']);
  });

  it('lee los ficheros antiguos guardados en claro', async () => {
    await mkdir(path.join(root, 'user-2'), { recursive: true });
    await writeFile(path.join(root, 'user-2/antiguo.pdf'), '%PDF antiguo');
    expect((await storage.read('user-2/antiguo.pdf')).toString()).toBe('%PDF antiguo');
    const { stream, size } = await storage.stream('user-2/antiguo.pdf');
    expect(size).toBe(12);
    expect(await text(stream)).toBe('%PDF antiguo');
  });

  it.each(['../fuera.pdf', 'a/../../b', '/absoluta', 'a//b', 'a/./b', ''])(
    'rechaza la clave %j',
    async (key) => {
      await expect(storage.put(key, Buffer.from('x'))).rejects.toThrow('no válida');
    },
  );
});

describe('LocalStorageService con cifrado', () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'docunex-storage-'));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  it('guarda en disco solo el contenido cifrado', async () => {
    const storage = storageFor(root, { STORAGE_ENCRYPTION_KEY: KEY });
    await storage.put('u/iban.pdf', Buffer.from('IBAN ES91 2100 0418 4502 0005 1332'));
    const onDisk = await readFile(path.join(root, 'u/iban.pdf'));
    expect(isEncrypted(onDisk)).toBe(true);
    expect(onDisk.includes('ES91')).toBe(false);
  });

  it('falla al servir un fichero manipulado', async () => {
    const storage = storageFor(root, { STORAGE_ENCRYPTION_KEY: KEY });
    await storage.put('u/doc.pdf', randomBytes(200_000));
    const file = path.join(root, 'u/doc.pdf');
    const data = await readFile(file);
    data[100_000]! ^= 1;
    await writeFile(file, data);
    await expect(storage.read('u/doc.pdf')).rejects.toThrow('dañado');
    const { stream } = await storage.stream('u/doc.pdf');
    await expect(buffer(stream)).rejects.toThrow('dañado');
  });

  it('sin la clave no lee los ficheros cifrados', async () => {
    await storageFor(root, { STORAGE_ENCRYPTION_KEY: KEY }).put('u/a.pdf', Buffer.from('a'));
    await expect(storageFor(root).read('u/a.pdf')).rejects.toThrow('STORAGE_ENCRYPTION_KEY');
  });

  it('cifra los ficheros existentes y rota la clave sin perder nada', async () => {
    const dir = path.join(root, 'rotacion');
    const plainStorage = storageFor(dir);
    await plainStorage.put('u/originals/a.pdf', Buffer.from('original a'));
    await plainStorage.put('u/pdf/b.pdf', Buffer.from('normalizado b'));

    // Primera pasada: cifra lo que estaba en claro; la segunda no cambia nada.
    const keys = new StorageKeyring(parseStorageKey(KEY));
    expect(await encryptFiles(dir, keys, { dryRun: true })).toMatchObject({ encrypted: 2 });
    expect(await encryptFiles(dir, keys)).toMatchObject({ encrypted: 2, unchanged: 0 });
    expect(await encryptFiles(dir, keys)).toMatchObject({ encrypted: 0, unchanged: 2 });
    expect(isEncrypted(await readFile(path.join(dir, 'u/pdf/b.pdf')))).toBe(true);

    // Rotación: clave nueva y la anterior solo para leer.
    const newKey = randomBytes(32).toString('base64');
    const rotated = storageFor(dir, {
      STORAGE_ENCRYPTION_KEY: newKey,
      STORAGE_ENCRYPTION_KEY_PREVIOUS: KEY,
    });
    expect((await rotated.read('u/pdf/b.pdf')).toString()).toBe('normalizado b');
    const rotatedKeys = new StorageKeyring(parseStorageKey(newKey), [parseStorageKey(KEY)]);
    expect(await encryptFiles(dir, rotatedKeys)).toMatchObject({ reencrypted: 2, failed: [] });

    // Ya no hace falta la clave anterior.
    const onlyNew = storageFor(dir, { STORAGE_ENCRYPTION_KEY: newKey });
    expect((await onlyNew.read('u/originals/a.pdf')).toString()).toBe('original a');
    await expect(
      storageFor(dir, { STORAGE_ENCRYPTION_KEY: KEY }).read('u/pdf/b.pdf'),
    ).rejects.toThrow('no está configurada');
  });
});
