import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccountModule } from './account/account.module.js';
import { AuthModule } from './auth/auth.module.js';
import { validateEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { FeedbackModule } from './feedback/feedback.module.js';
import { HealthController } from './health/health.controller.js';
import { JobsModule } from './jobs/jobs.module.js';
import { GenerationModule } from './generation/generation.module.js';
import { MailModule } from './mail/mail.module.js';
import { MeritsModule } from './merits/merits.module.js';
import { PositionsModule } from './positions/positions.module.js';
import { PreferencesModule } from './preferences/preferences.module.js';
import { ProceduresModule } from './procedures/procedures.module.js';
import { ProfileModule } from './profile/profile.module.js';
import { StorageModule } from './storage/storage.module.js';
import { UexModule } from './uex/uex.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    DatabaseModule,
    JobsModule,
    StorageModule,
    UsersModule,
    AuthModule,
    DocumentsModule,
    ProfileModule,
    MeritsModule,
    PositionsModule,
    GenerationModule,
    ProceduresModule,
    UexModule,
    FeedbackModule,
    PreferencesModule,
    MailModule,
    AccountModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
