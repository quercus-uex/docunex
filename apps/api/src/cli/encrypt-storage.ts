// Cifra los ficheros guardados que aún están en claro y, tras rotar la clave, los cifrados con una
// clave anterior (STORAGE_ENCRYPTION_KEY_PREVIOUS). Se puede repetir: lo ya cifrado no se toca.
// Uso: pnpm storage:encrypt [--dry-run]
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { type Env, validateEnv } from '../config/env.js';
import { encryptFiles } from '../storage/encrypt-files.js';
import { keyringFromEnv } from '../storage/keyring.js';

/** Solo la configuración: no necesita la base de datos. */
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv })] })
class EncryptStorageModule {}

async function main() {
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } });
  const app = await NestFactory.createApplicationContext(EncryptStorageModule, {
    logger: ['error', 'warn'],
  });
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  await app.close();

  const keys = keyringFromEnv({
    STORAGE_ENCRYPTION_KEY: config.get('STORAGE_ENCRYPTION_KEY', { infer: true }),
    STORAGE_ENCRYPTION_KEY_PREVIOUS: config.get('STORAGE_ENCRYPTION_KEY_PREVIOUS', { infer: true }),
  });
  if (!keys.current) throw new Error('Configura STORAGE_ENCRYPTION_KEY antes de cifrar');
  const root = path.resolve(config.get('STORAGE_DIR', { infer: true }));
  const dryRun = values['dry-run'];

  console.log(`${dryRun ? 'Simulación: ' : ''}cifrando los ficheros de ${root}…`);
  const result = await encryptFiles(root, keys, { dryRun });
  const verb = dryRun ? 'se cifrarían' : 'cifrados';
  console.log(`Ficheros en claro ${verb}: ${result.encrypted}`);
  console.log(`Ficheros con una clave anterior ${verb} de nuevo: ${result.reencrypted}`);
  console.log(`Ya cifrados con la clave actual: ${result.unchanged}`);
  console.log(
    `Temporales de más de una hora ${dryRun ? 'que se borrarían' : 'borrados'}: ${result.removedTemporaries}`,
  );
  for (const { file, error } of result.failed) console.error(`Error en ${file}: ${error}`);
  if (result.failed.length > 0) {
    console.error(`${result.failed.length} ficheros con errores: vuelve a ejecutar el comando.`);
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error(`Error: ${(error as Error).message}`);
  process.exitCode = 1;
}
