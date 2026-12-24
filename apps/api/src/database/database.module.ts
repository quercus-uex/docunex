import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.js';
import { createDataSourceOptions } from './data-source.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        ...createDataSourceOptions(config.get('DATABASE_URL', { infer: true })),
        // Las migraciones pendientes se aplican al arrancar, salvo en los procesos worker: así no hay
        // dos procesos aplicándolas a la vez (en producción, el worker arranca después de la API).
        migrationsRun: config.get('PROCESS_ROLE', { infer: true }) !== 'worker',
      }),
    }),
  ],
})
export class DatabaseModule {}
