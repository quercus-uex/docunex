import {
  type ContractSlot,
  contractDataSchema,
  DEFAULT_CONTRACT_DATA,
  getMeritType,
  sortByCvSection,
} from '@docunex/shared';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Document } from '../documents/document.entity.js';
import { documentDetected } from '../documents/document.mapper.js';
import { MeritDocument } from '../merits/merit-document.entity.js';
import { meritSummary } from '../merits/merit.mapper.js';
import { ProcedureDocument } from '../procedures/procedure-document.entity.js';
import { ProcedureMerit } from '../procedures/procedure-merit.entity.js';
import { Procedure } from '../procedures/procedure.entity.js';
import { ProfileService } from '../profile/profile.service.js';
import type {
  ContractSnapshot,
  GenerationSnapshot,
  PciSnapshot,
  SnapshotDocument,
  SnapshotProfile,
} from './snapshot.js';

function toSnapshotDocument(document: Document): SnapshotDocument {
  return {
    id: document.id,
    name: document.name,
    kind: document.kind,
    status: document.status,
    pdfKey: document.pdfKey,
    pdfSize: document.pdfSize,
    pageCount: document.pageCount,
    originalKey: document.originalKey,
    originalMime: document.originalMime,
    originalSize: document.originalSize,
    authenticity: document.authenticity,
    issuedAt: document.issuedAt,
    expiresAt: document.expiresAt,
    detected: documentDetected(document),
  };
}

/** Reúne todo lo que interviene en el expediente de un trámite (§8.1). */
@Injectable()
export class SnapshotService {
  constructor(
    private readonly profiles: ProfileService,
    @InjectRepository(Procedure) private readonly procedures: Repository<Procedure>,
    @InjectRepository(ProcedureMerit) private readonly meritLinks: Repository<ProcedureMerit>,
    @InjectRepository(ProcedureDocument)
    private readonly documentLinks: Repository<ProcedureDocument>,
    @InjectRepository(MeritDocument) private readonly meritDocuments: Repository<MeritDocument>,
    @InjectRepository(Document) private readonly documents: Repository<Document>,
  ) {}

  async load(userId: string, procedureId: string): Promise<GenerationSnapshot> {
    const procedure = await this.procedures.findOne({
      where: { id: procedureId, userId },
      relations: { position: true },
    });
    if (!procedure?.position) throw new NotFoundException('Trámite no encontrado');

    const [{ updatedAt: _updatedAt, ...profile }, documentLinks] = await Promise.all([
      this.profiles.get(userId),
      this.documentLinks.find({
        where: { procedureId },
        relations: { document: true },
        order: { position: 'ASC' },
      }),
    ]);
    const slots = new Map<string, SnapshotDocument[]>();
    for (const link of documentLinks) {
      if (!link.document) continue;
      slots.set(link.slot, [...(slots.get(link.slot) ?? []), toSnapshotDocument(link.document)]);
    }

    switch (procedure.kind) {
      case 'pci_application':
        return this.loadPci(userId, procedure, profile, slots);
      case 'contract_formalization':
        return this.loadContract(procedure, profile, slots);
    }
  }

  private async loadPci(
    userId: string,
    procedure: Procedure,
    profile: SnapshotProfile,
    slots: Map<string, SnapshotDocument[]>,
  ): Promise<PciSnapshot> {
    const meritLinks = await this.meritLinks.find({
      where: { procedureId: procedure.id },
      relations: { merit: true },
      order: { position: 'ASC' },
    });
    const meritIds = meritLinks.map((link) => link.meritId);
    const documentLinks = meritIds.length
      ? await this.meritDocuments.find({
          where: { meritId: In(meritIds) },
          relations: { document: true },
          order: { position: 'ASC' },
        })
      : [];
    const idDocument = profile.idDocumentId
      ? await this.documents.findOneBy({ id: profile.idDocumentId, userId })
      : null;

    const merits = meritLinks.flatMap(({ merit }) => {
      if (!merit) return [];
      const def = getMeritType(merit.type);
      const parsed = def.schema.safeParse(merit.data);
      return [
        {
          id: merit.id,
          type: merit.type,
          data: merit.data,
          // Se recalcula por si el catálogo ha cambiado desde que se guardó.
          cvSection: parsed.success ? def.cvSection(parsed.data) : merit.cvSection,
          summary: meritSummary(merit),
          documents: documentLinks
            .filter((link) => link.meritId === merit.id && link.document)
            .map((link) => toSnapshotDocument(link.document!)),
        },
      ];
    });

    return {
      kind: 'pci_application',
      profile,
      idDocument: idDocument && toSnapshotDocument(idDocument),
      position: {
        id: procedure.position!.id,
        code: procedure.position!.code,
        resolutionDate: procedure.position!.resolutionDate,
      },
      date: procedure.date,
      expone: procedure.expone,
      solicita: procedure.solicita,
      requirementDocuments: slots.get('requirements') ?? [],
      merits: sortByCvSection(merits),
    };
  }

  private loadContract(
    procedure: Procedure,
    profile: SnapshotProfile,
    slots: Map<string, SnapshotDocument[]>,
  ): ContractSnapshot {
    const position = procedure.position!;
    const data = contractDataSchema.safeParse({ ...DEFAULT_CONTRACT_DATA, ...procedure.data });
    return {
      kind: 'contract_formalization',
      profile,
      position: {
        id: position.id,
        code: position.code,
        title: position.title,
        area: position.area,
        department: position.department,
        center: position.center,
      },
      date: procedure.date,
      deadline: procedure.deadline,
      expone: procedure.expone,
      solicita: procedure.solicita,
      data: data.success ? data.data : DEFAULT_CONTRACT_DATA,
      documents: Object.fromEntries(slots) as Partial<Record<ContractSlot, SnapshotDocument[]>>,
    };
  }
}
