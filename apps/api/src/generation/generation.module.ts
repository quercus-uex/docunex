import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Document } from '../documents/document.entity.js';
import { MeritDocument } from '../merits/merit-document.entity.js';
import { ProcedureDocument } from '../procedures/procedure-document.entity.js';
import { ProcedureMerit } from '../procedures/procedure-merit.entity.js';
import { Procedure } from '../procedures/procedure.entity.js';
import { ProfileModule } from '../profile/profile.module.js';
import { GenerationEvents } from './generation-events.service.js';
import { GenerationProcessor } from './generation.processor.js';
import { PackageDocument } from './package-document.entity.js';
import { PackageFile } from './package-file.entity.js';
import { Package } from './package.entity.js';
import { PackagesController } from './packages.controller.js';
import { PackagesService } from './packages.service.js';
import { SnapshotService } from './snapshot.service.js';

@Module({
  imports: [
    ProfileModule,
    TypeOrmModule.forFeature([
      Package,
      PackageFile,
      PackageDocument,
      Procedure,
      ProcedureMerit,
      ProcedureDocument,
      MeritDocument,
      Document,
    ]),
  ],
  controllers: [PackagesController],
  providers: [SnapshotService, GenerationEvents, GenerationProcessor, PackagesService],
  exports: [SnapshotService, PackagesService],
})
export class GenerationModule {}
