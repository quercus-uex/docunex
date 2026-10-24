import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Document } from '../documents/document.entity.js';
import { GenerationModule } from '../generation/generation.module.js';
import { Merit } from '../merits/merit.entity.js';
import { PositionsModule } from '../positions/positions.module.js';
import { ProcedureDocument } from './procedure-document.entity.js';
import { ProcedureMerit } from './procedure-merit.entity.js';
import { Procedure } from './procedure.entity.js';
import { ProceduresController } from './procedures.controller.js';
import { ProceduresService } from './procedures.service.js';
import { RegistryEntry } from './registry-entry.entity.js';

@Module({
  imports: [
    PositionsModule,
    GenerationModule,
    TypeOrmModule.forFeature([
      Procedure,
      ProcedureMerit,
      ProcedureDocument,
      RegistryEntry,
      Merit,
      Document,
    ]),
  ],
  controllers: [ProceduresController],
  providers: [ProceduresService],
})
export class ProceduresModule {}
