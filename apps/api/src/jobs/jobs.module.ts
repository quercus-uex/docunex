import { Global, Module } from '@nestjs/common';
import { JobsService } from './jobs.service.js';
import { PgNotifications } from './pg-notifications.service.js';

@Global()
@Module({
  providers: [JobsService, PgNotifications],
  exports: [JobsService, PgNotifications],
})
export class JobsModule {}
