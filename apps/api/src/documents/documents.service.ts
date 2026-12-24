import {
  defaultDocumentName,
  type DocumentDto,
  type DocumentKind,
  type DocumentUsagesDto,
  newerVersions,
  type UpdateDocumentInput,
  type UploadResult,
} from '@docunex/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import { In, Not, Repository } from 'typeorm';
import { isUniqueViolation } from '../common/database-errors.js';
import { JobsService } from '../jobs/jobs.service.js';
import { MeritDocument } from '../merits/merit-document.entity.js';
import { meritSummary } from '../merits/merit.mapper.js';
import { ProcedureDocument } from '../procedures/procedure-document.entity.js';
import { Profile } from '../profile/profile.entity.js';
import { StorageService } from '../storage/storage.service.js';
import {
  NORMALIZE_DOCUMENT_QUEUE,
  type NormalizeDocumentJob,
} from './document-processor.service.js';
import { Document } from './document.entity.js';
import { type DocumentUsage, toDocumentDto } from './document.mapper.js';
import {
  type CombinedPart,
  combineIntoPdf,
  type DetectedType,
  detectFileType,
  DocumentProcessingError,
} from './normalize.js';

export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
}

export interface UploadOptions {
  /** Tipo de los documentos nuevos (desde el hueco de un trámite). */
  kind?: DocumentKind;
  /** Une todos los ficheros, en su orden, en un único documento. */
  combine?: boolean;
  /** Nombre del documento unido. */
  name?: string;
}

const UNSUPPORTED_FORMAT = 'Formato no admitido: sube un PDF o una imagen (JPG, PNG, TIFF o WebP).';

/**
 * Huella de un documento unido: la de la lista de huellas de sus ficheros, en su orden. Volver a unir
 * los mismos ficheros en el mismo orden es un duplicado; en otro orden, otro documento.
 */
export function combinedSha256(partHashes: readonly string[]): string {
  return createHash('sha256')
    .update(`combined:${partHashes.join(',')}`)
    .digest('hex');
}

function sha256Of(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export interface DocumentFile {
  stream: Readable;
  size: number;
  mime: string;
  filename: string;
}

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(Document) private readonly documents: Repository<Document>,
    @InjectRepository(MeritDocument) private readonly meritLinks: Repository<MeritDocument>,
    @InjectRepository(ProcedureDocument)
    private readonly procedureLinks: Repository<ProcedureDocument>,
    @InjectRepository(Profile) private readonly profiles: Repository<Profile>,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
  ) {}

  async list(
    userId: string,
    filters: { kind?: DocumentKind; q?: string; unused?: boolean },
  ): Promise<DocumentDto[]> {
    const query = this.documents
      .createQueryBuilder('document')
      .where('document.userId = :userId', { userId })
      .orderBy('document.createdAt', 'DESC');
    if (filters.kind) query.andWhere('document.kind = :kind', { kind: filters.kind });
    if (filters.q) {
      query.andWhere('(document.name ILIKE :q OR document.originalFilename ILIKE :q)', {
        q: `%${escapeLike(filters.q)}%`,
      });
    }
    if (filters.unused) {
      query
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM merit_documents link WHERE link.document_id = document.id)',
        )
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM procedure_documents link WHERE link.document_id = document.id)',
        )
        .andWhere(
          'NOT EXISTS (SELECT 1 FROM profiles profile WHERE profile.id_document_id = document.id)',
        );
    }
    return this.toDtos(userId, await query.getMany());
  }

  async get(userId: string, id: string): Promise<DocumentDto> {
    return this.toDto(userId, await this.findOwned(userId, id));
  }

  /** Méritos y trámites que lo usan, y si es la copia del DNI del perfil. */
  async usages(userId: string, id: string): Promise<DocumentUsagesDto> {
    await this.findOwned(userId, id);
    const [links, idDocument, procedureLinks] = await Promise.all([
      this.meritLinks.find({
        where: { documentId: id },
        relations: { merit: true },
        order: { merit: { cvSection: 'ASC', sortDate: 'DESC' } },
      }),
      this.profiles.existsBy({ userId, idDocumentId: id }),
      this.procedureLinks.find({
        where: { documentId: id },
        relations: { procedure: { position: true } },
        order: { procedure: { createdAt: 'DESC' } },
      }),
    ]);
    return {
      merits: links.flatMap(({ merit }) =>
        merit
          ? [
              {
                id: merit.id,
                type: merit.type,
                cvSection: merit.cvSection,
                summary: meritSummary(merit),
              },
            ]
          : [],
      ),
      idDocument,
      procedures: procedureLinks.flatMap(({ procedure, slot }) =>
        procedure?.position
          ? [
              {
                id: procedure.id,
                kind: procedure.kind,
                positionCode: procedure.position.code,
                slot,
              },
            ]
          : [],
      ),
    };
  }

  /**
   * Guarda cada fichero y encola su normalización. Un fichero rechazado no impide los demás. Con
   * `combine`, todos los ficheros forman un único documento (un único resultado).
   */
  async upload(
    userId: string,
    files: UploadedFile[],
    { kind, combine = false, name }: UploadOptions = {},
  ): Promise<UploadResult[]> {
    if (combine && files.length > 1) return [await this.uploadCombined(userId, files, kind, name)];
    const results: UploadResult[] = [];
    for (const file of files) {
      results.push(await this.uploadOne(userId, file, kind));
    }
    return results;
  }

  /**
   * Cambia los datos del documento; desde ese momento ya no se le propone nada. Solo si trae
   * `expiresAt` (aunque sea `null`) da la caducidad por decidida: si no, la leída sigue avisando.
   */
  async update(userId: string, id: string, input: UpdateDocumentInput): Promise<DocumentDto> {
    const document = await this.findOwned(userId, id);
    const now = new Date();
    Object.assign(document, input, { reviewedAt: now });
    if ('expiresAt' in input) document.expiryReviewedAt = now;
    return this.toDto(userId, await this.documents.save(document));
  }

  /**
   * Descarta la propuesta de tipo, nombre o fecha del documento. No decide la caducidad: si se leyó
   * una, sigue avisando de que parece caducado (avisar no cambia el documento) hasta que el usuario
   * ponga otra fecha o la deje vacía a propósito.
   */
  async dismissSuggestion(userId: string, id: string): Promise<DocumentDto> {
    const document = await this.findOwned(userId, id);
    document.reviewedAt = new Date();
    return this.toDto(userId, await this.documents.save(document));
  }

  /** Borra el documento y sus ficheros. Si lo usa algún mérito o trámite, `409` con sus usos. */
  async remove(userId: string, id: string): Promise<void> {
    const document = await this.findOwned(userId, id);
    const usages = await this.usages(userId, id);
    if (usages.merits.length > 0 || usages.procedures.length > 0) {
      throw new ConflictException({
        statusCode: 409,
        message:
          'El documento está en uso en algún mérito o trámite: quítalo de ahí antes de borrarlo',
        usages,
      });
    }
    await this.documents.delete(document.id);
    await this.storage.delete(document.originalKey);
    if (document.pdfKey) await this.storage.delete(document.pdfKey);
  }

  async reprocess(userId: string, id: string): Promise<DocumentDto> {
    const document = await this.findOwned(userId, id);
    if (document.status !== 'error') {
      throw new ConflictException('Solo se pueden reprocesar los documentos con error');
    }
    document.status = 'processing';
    document.errorMessage = null;
    await this.documents.save(document);
    await this.jobs.send<NormalizeDocumentJob>(NORMALIZE_DOCUMENT_QUEUE, { documentId: id });
    return this.toDto(userId, document);
  }

  async openFile(userId: string, id: string, variant: 'original' | 'pdf'): Promise<DocumentFile> {
    const document = await this.findOwned(userId, id);
    if (variant === 'original') {
      const { stream, size } = await this.storage.stream(document.originalKey);
      return { stream, size, mime: document.originalMime, filename: document.originalFilename };
    }
    if (!document.pdfKey) {
      throw new ConflictException('El documento todavía no tiene versión PDF');
    }
    const { stream, size } = await this.storage.stream(document.pdfKey);
    return { stream, size, mime: 'application/pdf', filename: `${document.name}.pdf` };
  }

  private async uploadOne(
    userId: string,
    file: UploadedFile,
    kind: DocumentKind | undefined,
  ): Promise<UploadResult> {
    const filename = file.originalname;
    const type = await detectFileType(file.buffer);
    if (!type) return { filename, status: 'rejected', error: UNSUPPORTED_FORMAT };
    return this.store(userId, {
      filename,
      name: defaultDocumentName(filename),
      kind,
      data: file.buffer,
      type,
      sha256: sha256Of(file.buffer),
    });
  }

  /**
   * Une los ficheros en un único PDF y lo guarda como un documento. El original es ese PDF, hecho con
   * cada fichero normalizado (las imágenes, a unos 200 ppp): los ficheros sueltos no se guardan. Si
   * alguno no es un PDF o una imagen, o no se puede procesar, no se guarda nada y el error dice cuál.
   */
  private async uploadCombined(
    userId: string,
    files: UploadedFile[],
    kind: DocumentKind | undefined,
    name: string | undefined,
  ): Promise<UploadResult> {
    const documentName = name ?? defaultDocumentName(files[0]!.originalname);
    const filename = `${documentName}.pdf`;
    const parts: CombinedPart[] = [];
    for (const file of files) {
      const type = await detectFileType(file.buffer);
      if (!type) {
        return {
          filename,
          status: 'rejected',
          error: `«${file.originalname}»: ${UNSUPPORTED_FORMAT.charAt(0).toLowerCase()}${UNSUPPORTED_FORMAT.slice(1)}`,
        };
      }
      parts.push({ data: file.buffer, mime: type.mime, filename: file.originalname });
    }
    const sha256 = combinedSha256(parts.map((part) => sha256Of(part.data)));
    const duplicate = await this.duplicate(userId, sha256, filename, kind);
    if (duplicate) return duplicate;

    let pdf: Uint8Array;
    try {
      ({ pdf } = await combineIntoPdf(parts));
    } catch (error) {
      if (error instanceof DocumentProcessingError) {
        return { filename, status: 'rejected', error: error.message };
      }
      throw error;
    }
    return this.store(userId, {
      filename,
      name: documentName,
      kind,
      data: pdf,
      type: { mime: 'application/pdf', extension: 'pdf' },
      sha256,
    });
  }

  /** Si ya hay un documento con esa huella, el resultado de la subida como duplicado. */
  private async duplicate(
    userId: string,
    sha256: string,
    filename: string,
    kind: DocumentKind | undefined,
  ): Promise<UploadResult | null> {
    const existing = await this.documents.findOneBy({ userId, sha256 });
    if (!existing) return null;
    // Si se vuelve a subir indicando el tipo (desde el hueco de un trámite) y no lo tenía, se le pone.
    if (kind && existing.kind === 'other') {
      existing.kind = kind;
      await this.documents.update(existing.id, { kind });
    }
    return { filename, status: 'duplicate', document: await this.toDto(userId, existing) };
  }

  /** Guarda el original, crea el documento y encola su normalización (salvo que sea un duplicado). */
  private async store(
    userId: string,
    file: {
      filename: string;
      name: string;
      kind: DocumentKind | undefined;
      data: Uint8Array;
      type: DetectedType;
      sha256: string;
    },
  ): Promise<UploadResult> {
    const { filename, sha256 } = file;
    const duplicate = await this.duplicate(userId, sha256, filename, file.kind);
    if (duplicate) return duplicate;

    const originalKey = `${userId}/originals/${sha256}.${file.type.extension}`;
    await this.storage.put(originalKey, file.data);

    let document: Document;
    try {
      document = await this.documents.save(
        this.documents.create({
          userId,
          name: file.name.slice(0, 255),
          kind: file.kind ?? 'other',
          originalFilename: filename.slice(0, 255),
          originalMime: file.type.mime,
          originalSize: file.data.length,
          originalKey,
          sha256,
          pdfKey: null,
          pdfSize: null,
          pageCount: null,
          issuedAt: null,
          expiresAt: null,
          expiryReviewedAt: null,
          status: 'processing',
          errorMessage: null,
          analysis: null,
          fingerprint: null,
          reviewedAt: null,
        }),
      );
    } catch (error) {
      // Dos subidas simultáneas del mismo fichero: gana la primera.
      const winner = isUniqueViolation(error)
        ? await this.documents.findOneBy({ userId, sha256 })
        : null;
      if (winner) {
        return { filename, status: 'duplicate', document: await this.toDto(userId, winner) };
      }
      throw error;
    }

    await this.jobs.send<NormalizeDocumentJob>(NORMALIZE_DOCUMENT_QUEUE, {
      documentId: document.id,
    });
    return { filename, status: 'created', document: await this.toDto(userId, document) };
  }

  private async toDto(userId: string, document: Document): Promise<DocumentDto> {
    const [dto] = await this.toDtos(userId, [document]);
    return dto!;
  }

  private async toDtos(userId: string, documents: Document[]): Promise<DocumentDto[]> {
    const [usage, newer] = await Promise.all([
      this.usageSummaries(userId, documents),
      this.newerVersions(userId),
    ]);
    return documents.map((document) =>
      toDocumentDto(document, usage.get(document.id), newer.get(document.id) ?? null),
    );
  }

  /** Versión más reciente de cada documento sustituido, entre todos los del usuario. */
  private async newerVersions(userId: string): Promise<Map<string, string>> {
    const documents = await this.documents.find({
      where: { userId, status: Not('error') },
      select: {
        id: true,
        kind: true,
        issuedAt: true,
        createdAt: true,
        fingerprint: true,
        analysis: true,
      },
    });
    return newerVersions(
      documents.map((document) => ({
        id: document.id,
        kind: document.kind,
        contentKind: document.analysis?.kind ?? null,
        issuedAt: document.issuedAt,
        createdAt: document.createdAt.toISOString(),
        fingerprint: document.fingerprint,
      })),
    );
  }

  private async usageSummaries(
    userId: string,
    documents: Document[],
  ): Promise<Map<string, DocumentUsage>> {
    const ids = documents.map((document) => document.id);
    if (ids.length === 0) return new Map();
    const [counts, procedureCounts, profile] = await Promise.all([
      this.meritLinks
        .createQueryBuilder('link')
        .select('link.documentId', 'documentId')
        .addSelect('COUNT(*)::int', 'merits')
        .where({ documentId: In(ids) })
        .groupBy('link.documentId')
        .getRawMany<{ documentId: string; merits: number }>(),
      this.procedureLinks
        .createQueryBuilder('link')
        .select('link.documentId', 'documentId')
        .addSelect('COUNT(DISTINCT link.procedureId)::int', 'procedures')
        .where({ documentId: In(ids) })
        .groupBy('link.documentId')
        .getRawMany<{ documentId: string; procedures: number }>(),
      this.profiles.findOne({ where: { userId }, select: { userId: true, idDocumentId: true } }),
    ]);
    const meritCounts = new Map(counts.map((row) => [row.documentId, row.merits]));
    const procedureCountsById = new Map(
      procedureCounts.map((row) => [row.documentId, row.procedures]),
    );
    return new Map(
      ids.map((id) => [
        id,
        {
          merits: meritCounts.get(id) ?? 0,
          procedures: procedureCountsById.get(id) ?? 0,
          idDocument: profile?.idDocumentId === id,
        },
      ]),
    );
  }

  private async findOwned(userId: string, id: string): Promise<Document> {
    const document = await this.documents.findOneBy({ id, userId });
    if (!document) throw new NotFoundException('Documento no encontrado');
    return document;
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
