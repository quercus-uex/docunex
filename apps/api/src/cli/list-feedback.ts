// Muestra los últimos mensajes de "¿Algo no funciona?".
// Uso: pnpm feedback:list [--limit 20] [--days 30]
import { NestFactory } from '@nestjs/core';
import { parseArgs } from 'node:util';
import { DataSource, MoreThan } from 'typeorm';
import { z } from 'zod';
import { Feedback } from '../feedback/feedback.entity.js';
import { CliModule } from './cli.module.js';
import { terminalSafe } from './terminal-text.js';

const optionsSchema = z.object({
  limit: z.coerce.number().int().positive().max(500).default(20),
  days: z.coerce.number().int().positive().optional(),
});

const dateFormat = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Madrid',
});

async function main() {
  const { values } = parseArgs({
    options: { limit: { type: 'string' }, days: { type: 'string' } },
  });
  const { limit, days } = optionsSchema.parse(values);

  const app = await NestFactory.createApplicationContext(CliModule, { logger: ['error', 'warn'] });
  try {
    const rows = await app
      .get(DataSource)
      .getRepository(Feedback)
      .find({
        where: days ? { createdAt: MoreThan(new Date(Date.now() - days * 86_400_000)) } : {},
        relations: { user: true },
        order: { createdAt: 'DESC' },
        take: limit,
      });
    if (rows.length === 0) {
      console.log('No hay mensajes.');
      return;
    }
    // Todo lo que escribe el usuario (o su navegador) se limpia antes de llevarlo a la terminal.
    const field = (value: string | null | undefined) =>
      value ? terminalSafe(value, { singleLine: true }) : '—';
    for (const row of rows.reverse()) {
      // El correo solo se muestra si el usuario aceptó que le respondan.
      const from = row.contactOk
        ? `${field(row.user?.email)} (acepta respuesta)`
        : `usuario ${row.userId}`;
      console.log(`── ${dateFormat.format(row.createdAt)} · ${from}`);
      console.log(`   Página: ${field(row.route)} · Versión: ${field(row.appVersion)}`);
      console.log(`   Navegador: ${field(row.userAgent)}`);
      console.log(
        terminalSafe(row.message)
          .split('\n')
          .map((line) => `   ${line}`)
          .join('\n'),
      );
      console.log();
    }
    console.log(`${rows.length} mensaje(s), del más antiguo al más reciente.`);
  } finally {
    await app.close();
  }
}

try {
  await main();
} catch (error) {
  const message = error instanceof z.ZodError ? z.prettifyError(error) : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
}
