import {
  createProcedureSchema,
  duplicateProcedureSchema,
  type PackageSummaryDto,
  type ProcedureDto,
  procedureMeritsSchema,
  procedureStatusSchema,
  registryEntryInputSchema,
  type SessionUser,
  slotDocumentsSchema,
  updateProcedureSchema,
  type ValidationResult,
} from '@docunex/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { ProceduresService } from './procedures.service.js';

@Controller('procedures')
export class ProceduresController {
  constructor(private readonly procedures: ProceduresService) {}

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<ProcedureDto[]> {
    return this.procedures.list(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createProcedureSchema))
    body: z.output<typeof createProcedureSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.create(user.id, body.kind, body.positionId);
  }

  /** Reutiliza una solicitud PCI para otra convocatoria: devuelve el borrador nuevo. */
  @Post(':id/duplicate')
  duplicate(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(duplicateProcedureSchema))
    body: z.output<typeof duplicateProcedureSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.duplicate(user.id, id, body.positionId);
  }

  @Get(':id')
  get(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProcedureDto> {
    return this.procedures.get(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateProcedureSchema))
    body: z.output<typeof updateProcedureSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.procedures.remove(user.id, id);
  }

  @Put(':id/merits')
  setMerits(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(procedureMeritsSchema))
    body: z.output<typeof procedureMeritsSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.setMerits(user.id, id, body.meritIds);
  }

  /** Documentos de un hueco del trámite (`requirements`, `identity`, `work_history`…). */
  @Put(':id/documents/:slot')
  setSlotDocuments(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('slot') slot: string,
    @Body(new ZodValidationPipe(slotDocumentsSchema))
    body: z.output<typeof slotDocumentsSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.setSlotDocuments(user.id, id, slot, body.documentIds);
  }

  @Get(':id/validation')
  validate(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ValidationResult> {
    return this.procedures.validate(user.id, id);
  }

  /** Encola la generación de una versión nueva del expediente (`202`). */
  @Post(':id/packages')
  @HttpCode(202)
  generate(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PackageSummaryDto> {
    return this.procedures.generate(user.id, id);
  }

  /** Anota el nº de registro con el último expediente; el trámite queda registrado. */
  @Post(':id/registry-entries')
  register(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(registryEntryInputSchema))
    body: z.output<typeof registryEntryInputSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.register(user.id, id, body);
  }

  @Patch(':id/registry-entries/:entryId')
  updateRegistryEntry(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body(new ZodValidationPipe(registryEntryInputSchema))
    body: z.output<typeof registryEntryInputSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.updateRegistryEntry(user.id, id, entryId, body);
  }

  /** Cierra (o reabre) un trámite registrado. */
  @Patch(':id/status')
  setStatus(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(procedureStatusSchema))
    body: z.output<typeof procedureStatusSchema>,
  ): Promise<ProcedureDto> {
    return this.procedures.setStatus(user.id, id, body.status);
  }
}
