import {
  bulkMeritsInputSchema,
  listMeritsQuerySchema,
  MAX_UPLOAD_BYTES,
  type MeritImportDto,
  type MeritDto,
  meritInputSchema,
  type MeritInputData,
  type SessionUser,
} from '@docunex/shared';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { z } from 'zod';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CvnImportService } from './cvn/cvn-import.service.js';
import { MeritsService } from './merits.service.js';

@Controller('merits')
export class MeritsController {
  constructor(
    private readonly merits: MeritsService,
    private readonly cvnImport: CvnImportService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: SessionUser,
    @Query(new ZodValidationPipe(listMeritsQuerySchema))
    query: z.output<typeof listMeritsQuerySchema>,
  ): Promise<MeritDto[]> {
    return this.merits.list(user.id, query);
  }

  @Post()
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(meritInputSchema)) body: MeritInputData,
  ): Promise<MeritDto> {
    return this.merits.create(user.id, body);
  }

  /** Crea varios méritos ya revisados por el usuario; si alguno no es válido, no se crea ninguno. */
  @Post('bulk')
  createMany(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(bulkMeritsInputSchema))
    body: z.output<typeof bulkMeritsInputSchema>,
  ): Promise<MeritDto[]> {
    return this.merits.createMany(user.id, body.merits);
  }

  /** Propone méritos a partir del CVN (PDF de la FECYT o su XML). No guarda nada. */
  @Post('import/cvn')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  importCvn(
    @CurrentUser() user: SessionUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<MeritImportDto> {
    if (!file) throw new BadRequestException('No se ha enviado ningún fichero');
    return this.cvnImport.propose(user.id, file.buffer);
  }

  @Get(':id')
  get(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string): Promise<MeritDto> {
    return this.merits.get(user.id, id);
  }

  @Put(':id')
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(meritInputSchema)) body: MeritInputData,
  ): Promise<MeritDto> {
    return this.merits.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.merits.remove(user.id, id);
  }
}
