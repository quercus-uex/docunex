import {
  duplicateFinder,
  type MeritImportDto,
  type MeritProposal,
  proposeMerit,
} from '@docunex/shared';
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Merit } from '../merit.entity.js';
import { mapCvnItems } from './cvn-mapping.js';
import { CvnImportError, extractCvnXml } from './cvn-source.js';
import { parseCvnXml } from './cvn-xml.js';

/** Propone méritos a partir del CVN. No guarda nada: el usuario elige cuáles añadir. */
@Injectable()
export class CvnImportService {
  constructor(@InjectRepository(Merit) private readonly merits: Repository<Merit>) {}

  async propose(userId: string, file: Uint8Array): Promise<MeritImportDto> {
    let mapped: ReturnType<typeof mapCvnItems>;
    try {
      mapped = mapCvnItems(parseCvnXml(await extractCvnXml(file)));
    } catch (error) {
      if (error instanceof CvnImportError) throw new BadRequestException(error.message);
      throw error;
    }

    const existing = await this.merits.find({
      where: { userId },
      select: { id: true, type: true, data: true },
    });
    const skipped = new Map(mapped.skipped.map((item) => [item.reason, item.count]));
    const owned = duplicateFinder(existing);
    // Dentro del CVN solo se descartan las repeticiones exactas, que no se llegan a enseñar.
    const proposed = duplicateFinder<MeritProposal>([], 1);
    const proposals: MeritProposal[] = [];
    for (const candidate of mapped.candidates) {
      // El mismo mérito repetido en el CVN se propone una sola vez.
      if (proposed.find(candidate)) {
        skipped.set(REPEATED, (skipped.get(REPEATED) ?? 0) + 1);
        continue;
      }
      const proposal = proposeMerit(candidate, `cvn-${proposals.length + 1}`);
      const full = { ...proposal, duplicateOf: owned.find(proposal)?.id ?? null };
      proposals.push(full);
      proposed.add(full);
    }
    return {
      proposals,
      skipped: [...skipped].map(([reason, count]) => ({ reason, count })),
    };
  }
}

const REPEATED = 'Repetidos dentro del CVN';
