import {
  businessDaysDeadline,
  CONTRACT_DEADLINE_BUSINESS_DAYS,
  type ContractData,
  DEFAULT_CONTRACT_DATA,
  defaultTexts,
  isProcedureLocked,
  isProcedureSlot,
  type PackageSummaryDto,
  PROCEDURE_DATA_SCHEMAS,
  PROCEDURE_KIND_INFO,
  type ProcedureDto,
  type ProcedureKind,
  type ProcedureStatus,
  type registryEntryInputSchema,
  type updateProcedureSchema,
  type ValidationResult,
} from '@docunex/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import type { z } from 'zod';
import { Document } from '../documents/document.entity.js';
import { PackagesService } from '../generation/packages.service.js';
import { isOutdated, today, validateSnapshot } from '../generation/snapshot.js';
import { SnapshotService } from '../generation/snapshot.service.js';
import { Merit } from '../merits/merit.entity.js';
import type { Position } from '../positions/position.entity.js';
import { PositionsService } from '../positions/positions.service.js';
import { Profile } from '../profile/profile.entity.js';
import { ProcedureDocument } from './procedure-document.entity.js';
import { ProcedureMerit } from './procedure-merit.entity.js';
import { Procedure } from './procedure.entity.js';
import { RegistryEntry } from './registry-entry.entity.js';

/** Cambios de estado que se hacen a mano (el resto los provoca generar o registrar). */
const MANUAL_TRANSITIONS: Partial<Record<ProcedureStatus, ProcedureStatus[]>> = {
  registered: ['closed'],
  closed: ['registered'],
};

type RegistryEntryInput = z.output<typeof registryEntryInputSchema>;
type UpdateProcedureInput = z.output<typeof updateProcedureSchema>;

/** Localidad de firma propuesta a partir del centro de la plaza o del domicilio. */
function guessPlace(position: Position, city: string | null): string | null {
  const text = `${position.center ?? ''} ${city ?? ''}`;
  if (/c[aá]ceres|plasencia/i.test(text)) return 'Cáceres';
  if (/badajoz|m[eé]rida/i.test(text)) return 'Badajoz';
  return null;
}

@Injectable()
export class ProceduresService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Procedure) private readonly procedures: Repository<Procedure>,
    @InjectRepository(Merit) private readonly merits: Repository<Merit>,
    @InjectRepository(Document) private readonly documents: Repository<Document>,
    @InjectRepository(RegistryEntry) private readonly registryEntries: Repository<RegistryEntry>,
    private readonly positions: PositionsService,
    private readonly snapshots: SnapshotService,
    private readonly packages: PackagesService,
  ) {}

  async list(userId: string): Promise<ProcedureDto[]> {
    const procedures = await this.query(userId).orderBy('procedure.createdAt', 'DESC').getMany();
    const latest = await this.packages.latest(procedures.map((procedure) => procedure.id));
    return procedures.map((procedure) => toProcedureDto(procedure, latest.get(procedure.id)));
  }

  async get(userId: string, id: string): Promise<ProcedureDto> {
    const procedure = await this.query(userId).andWhere('procedure.id = :id', { id }).getOne();
    if (!procedure) throw new NotFoundException('Trámite no encontrado');
    const latest = await this.packages.latest([id]);
    return toProcedureDto(procedure, latest.get(id));
  }

  /** Crea un borrador con la fecha de hoy, los textos propuestos y los valores de su tipo. */
  async create(userId: string, kind: ProcedureKind, positionId: string): Promise<ProcedureDto> {
    const position = await this.positions.findOwned(userId, positionId);
    if (
      kind === 'contract_formalization' &&
      (await this.procedures.existsBy({ userId, positionId, kind }))
    ) {
      throw new ConflictException(
        `Ya tienes un trámite de ${PROCEDURE_KIND_INFO[kind].label.toLowerCase()} para la plaza ${position.code}`,
      );
    }
    const id = await this.dataSource.transaction(async (manager) => {
      const base = {
        userId,
        kind,
        positionId,
        status: 'draft' as const,
        date: today(),
        ...defaultTexts(kind, position),
      };
      switch (kind) {
        case 'pci_application': {
          const procedure = await manager.save(
            manager.create(Procedure, { ...base, deadline: position.deadline, data: {} }),
          );
          // Todos los méritos, en el orden de la lista de méritos.
          const merits = await manager
            .getRepository(Merit)
            .createQueryBuilder('merit')
            .select(['merit.id'])
            .where({ userId })
            .orderBy('merit.sortDate', 'DESC', 'NULLS LAST')
            .addOrderBy('merit.createdAt', 'DESC')
            .getMany();
          if (merits.length > 0) {
            await manager.insert(
              ProcedureMerit,
              merits.map((merit, index) => ({
                procedureId: procedure.id,
                meritId: merit.id,
                position: index,
              })),
            );
          }
          return procedure.id;
        }
        case 'contract_formalization': {
          const profile = await manager.getRepository(Profile).findOneBy({ userId });
          const data: ContractData = {
            ...DEFAULT_CONTRACT_DATA,
            place: guessPlace(position, profile?.city ?? null),
            degreeProof:
              profile?.degreeUniversity && !/extremadura|\buex\b/i.test(profile.degreeUniversity)
                ? 'document'
                : 'uex_authorization',
          };
          // Los huecos empiezan vacíos: la web propone los documentos de cada uno (`slotCandidates`).
          const procedure = await manager.save(
            manager.create(Procedure, { ...base, deadline: null, data }),
          );
          return procedure.id;
        }
      }
    });
    return this.get(userId, id);
  }

  /**
   * Reutiliza una solicitud PCI para otra convocatoria: un borrador nuevo para `positionId` con la
   * misma selección de méritos y los mismos documentos de requisitos. Lo propio de la convocatoria no
   * se copia: la fecha es la de hoy, el plazo el de la plaza nueva y los textos de RedSara se proponen
   * de nuevo. La solicitud original no cambia (puede estar registrada o cerrada).
   */
  async duplicate(userId: string, id: string, positionId: string): Promise<ProcedureDto> {
    const source = await this.findOwned(userId, id);
    if (source.kind !== 'pci_application') {
      throw new BadRequestException(
        'Solo se pueden reutilizar las solicitudes de plaza PCI para otra convocatoria',
      );
    }
    const position = await this.positions.findOwned(userId, positionId);
    const copyId = await this.dataSource.transaction(async (manager) => {
      const copy = await manager.save(
        manager.create(Procedure, {
          userId,
          kind: source.kind,
          positionId,
          status: 'draft' as const,
          date: today(),
          deadline: position.deadline,
          ...defaultTexts(source.kind, position),
          data: {},
        }),
      );
      const merits = await manager.find(ProcedureMerit, {
        where: { procedureId: id },
        order: { position: 'ASC' },
      });
      if (merits.length > 0) {
        await manager.insert(
          ProcedureMerit,
          merits.map((link) => ({
            procedureId: copy.id,
            meritId: link.meritId,
            position: link.position,
          })),
        );
      }
      const documents = await manager.find(ProcedureDocument, {
        where: { procedureId: id },
        order: { slot: 'ASC', position: 'ASC' },
      });
      if (documents.length > 0) {
        await manager.insert(
          ProcedureDocument,
          documents.map((link) => ({
            procedureId: copy.id,
            slot: link.slot,
            documentId: link.documentId,
            position: link.position,
          })),
        );
      }
      return copy.id;
    });
    return this.get(userId, copyId);
  }

  async update(userId: string, id: string, input: UpdateProcedureInput): Promise<ProcedureDto> {
    const procedure = await this.findEditable(userId, id);
    if (input.positionId) await this.positions.findOwned(userId, input.positionId);
    const { data, ...fields } = input;
    if (data !== undefined) {
      // Se fusiona con lo guardado: cada pantalla envía solo lo que cambia y dos guardados
      // seguidos no se pisan.
      const parsed = PROCEDURE_DATA_SCHEMAS[procedure.kind].safeParse({
        ...procedure.data,
        ...data,
      });
      if (!parsed.success) {
        throw new BadRequestException({
          statusCode: 400,
          message: 'Datos del trámite no válidos',
          issues: parsed.error.issues.map((issue) => ({
            path: ['data', ...issue.path].join('.'),
            message: issue.message,
          })),
        });
      }
      // El plazo de la formalización se calcula desde el acta, salvo que se indique a mano.
      if (procedure.kind === 'contract_formalization' && fields.deadline === undefined) {
        const { minutesDate } = parsed.data as ContractData;
        const previous = (procedure.data as Partial<ContractData>).minutesDate ?? null;
        if (minutesDate !== previous) {
          fields.deadline = minutesDate
            ? businessDaysDeadline(minutesDate, CONTRACT_DEADLINE_BUSINESS_DAYS)
            : null;
        }
      }
      procedure.data = parsed.data;
    }
    await this.procedures.save(Object.assign(procedure, fields));
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { affected } = await this.procedures.delete({ id, userId });
    if (!affected) throw new NotFoundException('Trámite no encontrado');
  }

  async setMerits(userId: string, id: string, meritIds: string[]): Promise<ProcedureDto> {
    const procedure = await this.findEditable(userId, id);
    if (procedure.kind !== 'pci_application') {
      throw new BadRequestException('Este trámite no lleva méritos');
    }
    if (
      meritIds.length > 0 &&
      (await this.merits.countBy({ userId, id: In(meritIds) })) !== meritIds.length
    ) {
      throw new BadRequestException('Los méritos deben ser tuyos');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(ProcedureMerit, { procedureId: id });
      if (meritIds.length > 0) {
        await manager.insert(
          ProcedureMerit,
          meritIds.map((meritId, position) => ({ procedureId: id, meritId, position })),
        );
      }
    });
    return this.get(userId, id);
  }

  /** Sustituye los documentos de un hueco del trámite. */
  async setSlotDocuments(
    userId: string,
    id: string,
    slot: string,
    documentIds: string[],
  ): Promise<ProcedureDto> {
    const procedure = await this.findEditable(userId, id);
    if (!isProcedureSlot(procedure.kind, slot)) {
      throw new BadRequestException('Este trámite no tiene ese apartado de documentos');
    }
    if (
      documentIds.length > 0 &&
      (await this.documents.countBy({ userId, id: In(documentIds) })) !== documentIds.length
    ) {
      throw new BadRequestException('Los documentos deben ser tuyos');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(ProcedureDocument, { procedureId: id, slot });
      if (documentIds.length > 0) {
        await manager.insert(
          ProcedureDocument,
          documentIds.map((documentId, position) => ({
            procedureId: id,
            slot,
            documentId,
            position,
          })),
        );
      }
    });
    return this.get(userId, id);
  }

  /** Reglas del tipo de trámite sobre los datos actuales (sin generar nada). */
  async validate(userId: string, id: string): Promise<ValidationResult> {
    const [snapshot, generated] = await Promise.all([
      this.snapshots.load(userId, id),
      this.packages.latestDoneSnapshot(id),
    ]);
    return {
      ...validateSnapshot(snapshot),
      outdated: generated !== null && isOutdated(snapshot, generated),
    };
  }

  async generate(userId: string, id: string): Promise<PackageSummaryDto> {
    await this.findEditable(userId, id);
    return this.packages.enqueue(userId, id);
  }

  /**
   * Anota el nº de registro de RedSara con el último expediente generado. El trámite pasa a
   * `registered` y ya no se puede modificar.
   */
  async register(userId: string, id: string, input: RegistryEntryInput): Promise<ProcedureDto> {
    const procedure = await this.findOwned(userId, id);
    if (procedure.status !== 'generated') {
      throw new ConflictException(
        isProcedureLocked(procedure.status)
          ? 'El trámite ya está registrado'
          : 'Genera el expediente antes de registrarlo',
      );
    }
    const latest = (await this.packages.latest([id])).get(id);
    if (latest?.status !== 'done') {
      throw new ConflictException(
        'La última generación del expediente no ha terminado bien: vuelve a generarlo antes de registrarlo',
      );
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.insert(RegistryEntry, {
        userId,
        procedureId: id,
        packageId: latest.id,
        number: input.number,
        registeredAt: new Date(input.registeredAt),
        notes: input.notes,
      });
      await manager.update(Procedure, { id }, { status: 'registered' });
    });
    return this.get(userId, id);
  }

  /** Corrige un asiento ya anotado (nº, fecha o notas). */
  async updateRegistryEntry(
    userId: string,
    id: string,
    entryId: string,
    input: RegistryEntryInput,
  ): Promise<ProcedureDto> {
    const { affected } = await this.registryEntries.update(
      { id: entryId, procedureId: id, userId },
      { number: input.number, registeredAt: new Date(input.registeredAt), notes: input.notes },
    );
    if (!affected) throw new NotFoundException('Asiento no encontrado');
    return this.get(userId, id);
  }

  /** Cierra un trámite registrado o lo reabre. */
  async setStatus(userId: string, id: string, status: ProcedureStatus): Promise<ProcedureDto> {
    const procedure = await this.findOwned(userId, id);
    if (!MANUAL_TRANSITIONS[procedure.status]?.includes(status)) {
      throw new ConflictException('El trámite no puede pasar a ese estado');
    }
    await this.procedures.update({ id }, { status });
    return this.get(userId, id);
  }

  private query(userId: string) {
    return this.procedures
      .createQueryBuilder('procedure')
      .innerJoinAndSelect('procedure.position', 'position')
      .leftJoinAndSelect('procedure.merits', 'meritLink')
      .leftJoinAndSelect('procedure.documents', 'documentLink')
      .leftJoinAndSelect('procedure.registryEntries', 'entry')
      .leftJoin('entry.package', 'entryPackage')
      .addSelect(['entryPackage.id', 'entryPackage.version'])
      .where('procedure.userId = :userId', { userId });
  }

  private async findOwned(userId: string, id: string): Promise<Procedure> {
    const procedure = await this.procedures.findOneBy({ id, userId });
    if (!procedure) throw new NotFoundException('Trámite no encontrado');
    return procedure;
  }

  /** El trámite, si todavía se puede modificar (no está registrado ni cerrado). */
  private async findEditable(userId: string, id: string): Promise<Procedure> {
    const procedure = await this.findOwned(userId, id);
    if (isProcedureLocked(procedure.status)) {
      throw new ConflictException('El trámite está registrado y ya no se puede modificar');
    }
    return procedure;
  }
}

function byPosition<T extends { position: number }>(links: T[] | undefined): T[] {
  return [...(links ?? [])].sort((a, b) => a.position - b.position);
}

function toProcedureDto(
  procedure: Procedure,
  latestPackage: PackageSummaryDto | undefined,
): ProcedureDto {
  const position = procedure.position!;
  const documents: Record<string, string[]> = {};
  for (const link of byPosition(procedure.documents)) {
    (documents[link.slot] ??= []).push(link.documentId);
  }
  const data =
    procedure.kind === 'contract_formalization'
      ? { ...DEFAULT_CONTRACT_DATA, ...(procedure.data as Partial<ContractData>) }
      : {};
  return {
    id: procedure.id,
    kind: procedure.kind,
    status: procedure.status,
    position: {
      id: position.id,
      code: position.code,
      resolutionDate: position.resolutionDate,
      title: position.title,
      deadline: position.deadline,
      area: position.area,
      department: position.department,
      center: position.center,
    },
    date: procedure.date,
    deadline: procedure.deadline,
    expone: procedure.expone,
    solicita: procedure.solicita,
    data,
    meritIds: byPosition(procedure.merits).map((link) => link.meritId),
    documents,
    latestPackage: latestPackage ?? null,
    registryEntries: [...(procedure.registryEntries ?? [])]
      .sort((a, b) => a.registeredAt.getTime() - b.registeredAt.getTime())
      .map((entry) => ({
        id: entry.id,
        number: entry.number,
        registeredAt: entry.registeredAt.toISOString(),
        notes: entry.notes,
        packageId: entry.packageId,
        packageVersion: entry.package!.version,
        createdAt: entry.createdAt.toISOString(),
      })),
    createdAt: procedure.createdAt.toISOString(),
    updatedAt: procedure.updatedAt.toISOString(),
  } as ProcedureDto;
}
