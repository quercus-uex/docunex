import { analyzeDocument, contentFingerprint, EXPIRING_KINDS } from '@docunex/shared';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { In, IsNull, LessThan, Raw, Repository } from 'typeorm';
import type { Env } from '../config/env.js';
import { today } from '../generation/snapshot.js';
import {
  INTERRUPTED_MESSAGE,
  JobsService,
  RECOVERY_INTERVAL_MS,
  STALE_AFTER_MS,
} from '../jobs/jobs.service.js';
import { StorageService } from '../storage/storage.service.js';
import { Document } from './document.entity.js';
import { extractPageTexts } from '../pdf/text.js';
import {
  DocumentProcessingError,
  documentAuthenticity,
  imageToPdf,
  normalizePdf,
} from './normalize.js';
import { closeOcr, configureOcr, ocrPageTexts } from './ocr.js';

export const NORMALIZE_DOCUMENT_QUEUE = 'document.normalize';

export interface NormalizeDocumentJob {
  documentId: string;
}

/** Por debajo de estos caracteres se considera que el PDF no tiene texto (una foto o un escaneo). */
const MIN_TEXT_LENGTH = 30;

type DocumentContent = Pick<Document, 'authenticity' | 'analysis' | 'fingerprint'>;

/** Worker que convierte cada documento subido en su versión PDF normalizada y la analiza. */
@Injectable()
export class DocumentProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DocumentProcessor.name);

  constructor(
    @InjectRepository(Document) private readonly documents: Repository<Document>,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Solo en los procesos que hacen el trabajo pesado (no en los que solo atienden HTTP).
    if (!this.jobs.processesJobs) return;
    const concurrency = this.config.get('DOCUMENT_CONCURRENCY', { infer: true });
    configureOcr({ workers: concurrency });
    await this.jobs.work<NormalizeDocumentJob>(
      NORMALIZE_DOCUMENT_QUEUE,
      ({ documentId }) => this.process(documentId),
      { concurrency },
    );
    this.jobs.every('Documentos interrumpidos', RECOVERY_INTERVAL_MS, () =>
      this.recoverInterrupted(),
    );
    // En segundo plano: no retrasa el arranque.
    void this.analyzeExisting().catch((error: unknown) =>
      this.logger.error('Análisis de los documentos', (error as Error).stack),
    );
  }

  onApplicationShutdown(): Promise<void> {
    return closeOcr();
  }

  /**
   * Pasa a error los documentos que se quedaron procesándose porque el proceso que los hacía murió
   * (sin trabajo pendiente en la cola), para que se puedan reprocesar. Devuelve cuántos.
   */
  async recoverInterrupted(staleAfterMs = STALE_AFTER_MS): Promise<number> {
    const candidates = await this.documents.find({
      where: { status: 'processing', updatedAt: LessThan(new Date(Date.now() - staleAfterMs)) },
      select: { id: true },
    });
    let recovered = 0;
    for (const { id } of candidates) {
      if (await this.jobs.hasPendingJob(NORMALIZE_DOCUMENT_QUEUE, { documentId: id })) continue;
      const { affected } = await this.documents.update(
        { id, status: 'processing' },
        { status: 'error', errorMessage: INTERRUPTED_MESSAGE },
      );
      recovered += affected ?? 0;
    }
    if (recovered > 0) this.logger.warn(`Documentos interrumpidos pasados a error: ${recovered}`);
    return recovered;
  }

  /**
   * Completa los documentos procesados antes de que se guardara su autenticidad (los PDF) o su
   * análisis (o, en los de identidad y residencia, la caducidad del análisis), leyendo su original y
   * su versión normalizada.
   */
  async analyzeExisting(): Promise<void> {
    const pending = await this.documents.find({
      where: [
        { originalMime: 'application/pdf', status: 'ready', authenticity: IsNull() },
        { status: 'ready', analysis: IsNull() },
        {
          status: 'ready',
          kind: In(EXPIRING_KINDS),
          analysis: Raw((column) => `NOT (${column} ? 'expiresAt')`),
        },
      ],
      select: {
        id: true,
        originalKey: true,
        originalMime: true,
        originalFilename: true,
        pdfKey: true,
      },
    });
    for (const document of pending) {
      try {
        const isPdf = document.originalMime === 'application/pdf';
        const original = isPdf ? await this.storage.read(document.originalKey) : null;
        const pdf = document.pdfKey ? await this.storage.read(document.pdfKey) : original;
        if (!pdf) continue;
        await this.documents.update(document.id, await this.content(document, original, pdf));
      } catch (error) {
        this.logger.warn(`Documento ${document.id}: ${(error as Error).message}`);
      }
    }
  }

  async process(documentId: string): Promise<void> {
    const document = await this.documents.findOneBy({ id: documentId });
    if (!document || document.status !== 'processing') return;

    try {
      const original = await this.storage.read(document.originalKey);
      const isPdf = document.originalMime === 'application/pdf';
      const { pdf, pageCount } = isPdf ? await normalizePdf(original) : await imageToPdf(original);

      const pdfKey = `${document.userId}/pdf/${document.id}.pdf`;
      await this.storage.put(pdfKey, pdf);
      await this.documents.update(document.id, {
        status: 'ready',
        pdfKey,
        pdfSize: pdf.length,
        pageCount,
        ...(await this.content(document, isPdf ? original : null, pdf)),
        errorMessage: null,
      });
    } catch (error) {
      const expected = error instanceof DocumentProcessingError;
      if (!expected) this.logger.error(`Documento ${document.id}`, (error as Error).stack);
      await this.documents.update(document.id, {
        status: 'error',
        errorMessage: expected
          ? error.message
          : 'Error inesperado al procesar el documento. Prueba a reprocesarlo.',
      });
    }
  }

  /**
   * Lo que se deduce del contenido: cómo se verifica (si el original es un PDF), el análisis de su
   * texto y la huella para reconocer otras versiones. Si no tiene texto, se lee con OCR solo para
   * analizarlo; la huella y la autenticidad dependen únicamente del texto real del PDF.
   */
  private async content(
    document: Pick<Document, 'id' | 'originalFilename'>,
    original: Uint8Array | null,
    pdf: Uint8Array,
  ): Promise<DocumentContent> {
    const pageTexts = original ? extractPageTexts(pdf) : [];
    let analyzedTexts = pageTexts;
    if (pageTexts.join('').length < MIN_TEXT_LENGTH) {
      try {
        analyzedTexts = await ocrPageTexts(pdf);
      } catch (error) {
        this.logger.warn(`OCR del documento ${document.id}: ${(error as Error).message}`);
      }
    }
    const fingerprint = contentFingerprint(pageTexts);
    return {
      authenticity: original ? documentAuthenticity(original, pageTexts) : null,
      analysis: analyzeDocument({
        filename: document.originalFilename,
        pageTexts: analyzedTexts,
        today: today(),
      }),
      fingerprint: fingerprint && createHash('sha256').update(fingerprint).digest('hex'),
    };
  }
}
