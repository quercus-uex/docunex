import { Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { validateEnv } from './config/env.js';
import { servesHttp } from './config/process-role.js';
import { startWorkerHealthServer } from './health/worker-health.js';

async function bootstrap() {
  // El papel decide cómo se arranca: se lee del entorno una vez que ConfigModule ha cargado el .env.
  await ConfigModule.envVariablesLoaded;
  const { PROCESS_ROLE: role, PORT: port } = validateEnv(process.env);

  if (servesHttp(role)) {
    const app = configureApp(await NestFactory.create(AppModule));
    await app.listen(port);
    Logger.log(`API (${role}) escuchando en http://localhost:${port}/api`, 'Bootstrap');
    return;
  }

  // Solo trabajos en segundo plano: sin las rutas de la API, salvo una comprobación de salud mínima.
  // Al recibir SIGTERM, Nest cierra la aplicación (espera a los trabajos en curso) y el proceso sale.
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  await app.init();
  await startWorkerHealthServer(app.get(DataSource), port);
  Logger.log(`Worker en marcha (salud en http://localhost:${port}/api/health)`, 'Bootstrap');
}
await bootstrap();
