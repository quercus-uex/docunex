import type {
  NumberedDocumentDto,
  PackageBlockLayout,
  PackageFileDto,
  PackageFileRole,
  ValidationIssue,
} from '@docunex/shared';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, LessThan, Repository } from 'typeorm';
import type { Env } from '../config/env.js';
import {
  INTERRUPTED_MESSAGE,
  JobsService,
  RECOVERY_INTERVAL_MS,
  STALE_AFTER_MS,
} from '../jobs/jobs.service.js';
import { extractPageTexts } from '../pdf/text.js';
import { Procedure } from '../procedures/procedure.entity.js';
import { StorageService } from '../storage/storage.service.js';
import { GenerationError, type ReadPdf } from './assemble.js';
import { assembleContract } from './assemble-contract.js';
import { assembleWithinLimit, sizeWarnings } from './fit-size.js';
import { GenerationEvents } from './generation-events.service.js';
import { PackageDocument } from './package-document.entity.js';
import { PackageFile } from './package-file.entity.js';
import { Package } from './package.entity.js';
import { toPackageSummary } from './package.mapper.js';
import { checkPackage } from './self-check.js';
import { type ContractSnapshot, type PciSnapshot, validateSnapshot } from './snapshot.js';
import { SnapshotService } from './snapshot.service.js';

export const GENERATE_PACKAGE_QUEUE = 'procedure.generate';

export interface GeneratePackageJob {
  packageId: string;
}

/** Resultado de generar un expediente, sea del tipo que sea. */
interface Generated {
  files: { filename: string; role: PackageFileRole; data: Uint8Array; pageCount: number }[];
  layout: PackageBlockLayout[];
  documents: NumberedDocumentDto[];
  warnings: ValidationIssue[];
}

type Progress = (step: string) => Promise<void>;

/**
 * Worker que genera el expediente de un trámite (§8). Cada proceso genera `GENERATION_CONCURRENCY` a
 * la vez (uno por defecto: cada generación puede ocupar varios cientos de MB).
 */
@Injectable()
export class GenerationProcessor implements OnApplicationBootstrap {
  private readonly logger = new Logger(GenerationProcessor.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Package) private readonly packages: Repository<Package>,
    private readonly snapshots: SnapshotService,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
    private readonly events: GenerationEvents,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.jobs.work<GeneratePackageJob>(
      GENERATE_PACKAGE_QUEUE,
      ({ packageId }) => this.process(packageId),
      { concurrency: this.config.get('GENERATION_CONCURRENCY', { infer: true }) },
    );
    this.jobs.every('Expedientes interrumpidos', RECOVERY_INTERVAL_MS, () =>
      this.recoverInterrupted(),
    );
  }

  /**
   * Da por fallidos los expedientes que se quedaron en cola o generándose porque el proceso que los
   * hacía murió (sin trabajo pendiente en la cola), para que se puedan volver a generar: si no,
   * seguirían «generándose» para siempre y no se podría pedir otra versión. Devuelve cuántos.
   */
  async recoverInterrupted(staleAfterMs = STALE_AFTER_MS): Promise<number> {
    const active = In(['queued', 'running']);
    const candidates = await this.packages.find({
      where: { status: active, updatedAt: LessThan(new Date(Date.now() - staleAfterMs)) },
      select: { id: true },
    });
    let recovered = 0;
    for (const { id } of candidates) {
      if (await this.jobs.hasPendingJob(GENERATE_PACKAGE_QUEUE, { packageId: id })) continue;
      const { affected } = await this.packages.update(
        { id, status: active },
        {
          status: 'failed',
          progress: null,
          errors: [{ code: 'GENERATION_INTERRUPTED', message: INTERRUPTED_MESSAGE }],
          finishedAt: new Date(),
        },
      );
      if (!affected) continue;
      recovered++;
      const pkg = await this.packages.findOneBy({ id });
      if (pkg) this.events.emit({ ...toPackageSummary(pkg), files: [] });
    }
    if (recovered > 0)
      this.logger.warn(`Expedientes interrumpidos marcados como fallidos: ${recovered}`);
    return recovered;
  }

  async process(packageId: string): Promise<void> {
    const pkg = await this.packages.findOneBy({ id: packageId });
    if (!pkg || pkg.status !== 'queued') return;

    // Ficheros generados, para el último evento (la relación no se guarda con `save`).
    let fileDtos: PackageFileDto[] = [];
    const update = async (changes: Partial<Package>) => {
      Object.assign(pkg, changes);
      await this.packages.save(pkg);
      this.events.emit({ ...toPackageSummary(pkg), files: fileDtos });
    };
    const fail = (errors: ValidationIssue[]) =>
      update({ status: 'failed', progress: null, errors, finishedAt: new Date() });
    const progress: Progress = (step) => update({ progress: step });

    try {
      await update({ status: 'running', progress: 'Preparando los datos' });
      const snapshot = await this.snapshots.load(pkg.userId, pkg.procedureId);
      const validation = validateSnapshot(snapshot);
      await update({ snapshot, warnings: validation.warnings });
      if (validation.errors.length > 0) return await fail(validation.errors);

      const result =
        snapshot.kind === 'pci_application'
          ? await this.generatePci(snapshot, progress)
          : await this.generateContract(snapshot, progress);
      if (result.files.length === 0) throw new GenerationError('No se ha generado ningún fichero');

      // El aviso de tamaño estimado ya no aplica: manda el tamaño real.
      const warnings = [
        ...validation.warnings.filter((warning) => warning.code !== 'SIZE_ESTIMATE_OVER_LIMIT'),
        ...result.warnings,
      ];

      const files: Omit<PackageFile, 'package'>[] = [];
      for (const [index, file] of result.files.entries()) {
        const storageKey = `${pkg.userId}/packages/${pkg.id}/${index}.pdf`;
        await this.storage.put(storageKey, file.data);
        files.push({
          packageId: pkg.id,
          index,
          filename: file.filename,
          role: file.role,
          storageKey,
          size: file.data.length,
          pageCount: file.pageCount,
        });
      }
      await this.dataSource.transaction(async (manager) => {
        await manager.insert(PackageFile, files);
        if (result.documents.length > 0) {
          await manager.insert(
            PackageDocument,
            result.documents.map((document) => ({ packageId: pkg.id, ...document })),
          );
        }
        await manager.update(
          Procedure,
          { id: pkg.procedureId, status: 'draft' },
          { status: 'generated' },
        );
      });
      fileDtos = files.map(({ index, filename, role, size, pageCount }) => ({
        index,
        filename,
        role,
        size,
        pageCount,
      }));
      await update({
        status: 'done',
        progress: null,
        size: files.reduce((total, file) => total + file.size, 0),
        pageCount: files[0]!.pageCount,
        layout: result.layout,
        warnings,
        finishedAt: new Date(),
      });
    } catch (error) {
      if (error instanceof SelfCheckError) return await fail(error.issues);
      const expected = error instanceof GenerationError;
      if (!expected) this.logger.error(`Paquete ${pkg.id}`, (error as Error).stack);
      await fail([
        {
          code: 'GENERATION_ERROR',
          message: expected
            ? error.message
            : 'Error inesperado al generar el expediente. Vuelve a intentarlo.',
        },
      ]);
    }
  }

  private readPdf: ReadPdf = async (document) => {
    if (!document.pdfKey) throw new GenerationError(`"${document.name}" no tiene versión PDF`);
    return this.storage.read(document.pdfKey);
  };

  /** Solicitud PCI: un único PDF con sellos `DOC_nn`, comprobado al final. */
  private async generatePci(snapshot: PciSnapshot, progress: Progress): Promise<Generated> {
    const result = await assembleWithinLimit(snapshot, this.readPdf, progress);
    await progress('Comprobando el resultado');
    const problems = checkPackage(result.pdf, result.layout, result.documents);
    if (problems.length > 0) throw new SelfCheckError(problems);
    const name = [snapshot.profile.lastNames, snapshot.profile.firstName]
      .filter(Boolean)
      .join(', ');
    return {
      files: [
        {
          filename: `Solicitud ${snapshot.position.code}${name ? ` - ${name}` : ''}.pdf`,
          role: 'main',
          data: result.pdf,
          pageCount: result.pageCount,
        },
      ],
      layout: result.layout,
      documents: result.documents,
      warnings: sizeWarnings(result.pdf.length, result.documents),
    };
  }

  /** Formalización del contrato: varios ficheros (ver `planContractFiles`). */
  private async generateContract(
    snapshot: ContractSnapshot,
    progress: Progress,
  ): Promise<Generated> {
    const result = await assembleContract(
      snapshot,
      {
        readPdf: this.readPdf,
        readOriginal: (document) => this.storage.read(document.originalKey),
      },
      progress,
    );
    await progress('Comprobando el resultado');
    const [first] = extractPageTexts(result.files[0]!.data);
    if (!first?.includes(snapshot.position.code)) {
      throw new GenerationError(
        'La solicitud de formalización generada no contiene el código de la plaza.',
      );
    }
    return { ...result, documents: [] };
  }
}

/** La autocomprobación ha encontrado problemas: se muestran como errores del expediente. */
class SelfCheckError extends GenerationError {
  constructor(readonly issues: ValidationIssue[]) {
    super(issues.map((issue) => issue.message).join(' '));
  }
}
