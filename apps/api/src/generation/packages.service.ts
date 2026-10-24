import type { PackageDto, PackageSummaryDto } from '@docunex/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Readable } from 'node:stream';
import { In, Repository } from 'typeorm';
import { createZip } from '../common/zip.js';
import { JobsService } from '../jobs/jobs.service.js';
import { StorageService } from '../storage/storage.service.js';
import { GENERATE_PACKAGE_QUEUE, type GeneratePackageJob } from './generation.processor.js';
import { Package } from './package.entity.js';
import { toPackageDto, toPackageSummary } from './package.mapper.js';
import type { GenerationSnapshot } from './snapshot.js';

@Injectable()
export class PackagesService {
  constructor(
    @InjectRepository(Package) private readonly packages: Repository<Package>,
    private readonly storage: StorageService,
    private readonly jobs: JobsService,
  ) {}

  /** Crea la versión siguiente y la encola. El trámite debe ser del usuario (lo comprueba quien llama). */
  async enqueue(userId: string, procedureId: string): Promise<PackageSummaryDto> {
    const busy = await this.packages.existsBy({
      procedureId,
      status: In(['queued', 'running']),
    });
    if (busy) throw new ConflictException('Ya se está generando el expediente de este trámite');
    const last = await this.packages.findOne({
      where: { procedureId },
      order: { version: 'DESC' },
      select: { id: true, version: true },
    });
    const pkg = await this.packages.save(
      this.packages.create({
        userId,
        procedureId,
        version: (last?.version ?? 0) + 1,
        status: 'queued',
        progress: 'En cola',
      }),
    );
    await this.jobs.send<GeneratePackageJob>(GENERATE_PACKAGE_QUEUE, { packageId: pkg.id });
    return toPackageSummary(pkg);
  }

  async get(userId: string, id: string): Promise<PackageDto> {
    const pkg = await this.packages.findOne({
      where: { id, userId },
      relations: { documents: true, files: true },
      order: { documents: { code: 'ASC' }, files: { index: 'ASC' } },
    });
    if (!pkg) throw new NotFoundException('Expediente no encontrado');
    return toPackageDto(pkg);
  }

  /** Última versión de cada trámite. */
  async latest(procedureIds: string[]): Promise<Map<string, PackageSummaryDto>> {
    if (procedureIds.length === 0) return new Map();
    const rows = await this.packages
      .createQueryBuilder('pkg')
      .distinctOn(['pkg.procedureId'])
      .where({ procedureId: In(procedureIds) })
      .orderBy('pkg.procedureId')
      .addOrderBy('pkg.version', 'DESC')
      .getMany();
    const files = await this.packages.find({
      where: { id: In(rows.map((pkg) => pkg.id)) },
      relations: { files: true },
      select: { id: true, files: true },
      order: { files: { index: 'ASC' } },
    });
    const filesById = new Map(files.map((pkg) => [pkg.id, pkg.files]));
    return new Map(
      rows.map((pkg) => [
        pkg.procedureId,
        toPackageSummary(Object.assign(pkg, { files: filesById.get(pkg.id) ?? [] })),
      ]),
    );
  }

  /** Instantánea con la que se generó el último expediente terminado del trámite, si lo hay. */
  async latestDoneSnapshot(procedureId: string): Promise<GenerationSnapshot | null> {
    const pkg = await this.packages.findOne({
      where: { procedureId, status: 'done' },
      order: { version: 'DESC' },
      select: { id: true, snapshot: true },
    });
    return pkg?.snapshot ?? null;
  }

  /** Un fichero del expediente. */
  async openFile(
    userId: string,
    id: string,
    index: number,
  ): Promise<{ stream: Readable; size: number; filename: string }> {
    const pkg = await this.findDone(userId, id);
    const file = pkg.files?.find((candidate) => candidate.index === index);
    if (!file) throw new NotFoundException('Fichero no encontrado');
    const { stream, size } = await this.storage.stream(file.storageKey);
    return { stream, size, filename: file.filename };
  }

  /** Todos los ficheros del expediente en un ZIP. */
  async zip(userId: string, id: string): Promise<{ data: Buffer; filename: string }> {
    const pkg = await this.findDone(userId, id);
    const entries = [];
    for (const file of pkg.files ?? []) {
      entries.push({ name: file.filename, data: await this.storage.read(file.storageKey) });
    }
    const code = pkg.procedure?.position?.code ?? 'tramite';
    return { data: createZip(entries), filename: `Expediente ${code} v${pkg.version}.zip` };
  }

  private async findDone(userId: string, id: string): Promise<Package> {
    const pkg = await this.packages.findOne({
      where: { id, userId },
      relations: { files: true, procedure: { position: true } },
      order: { files: { index: 'ASC' } },
    });
    if (!pkg) throw new NotFoundException('Expediente no encontrado');
    if (pkg.status !== 'done') throw new ConflictException('El expediente no se ha generado');
    return pkg;
  }
}
