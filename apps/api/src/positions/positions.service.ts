import type { PositionData, PositionDto, PositionProcedureDto } from '@docunex/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { isUniqueViolation } from '../common/database-errors.js';
import { Procedure } from '../procedures/procedure.entity.js';
import { Position } from './position.entity.js';

export function toPositionDto(position: Position, procedures: PositionProcedureDto[]): PositionDto {
  return {
    id: position.id,
    code: position.code,
    resolutionDate: position.resolutionDate,
    title: position.title,
    area: position.area,
    department: position.department,
    center: position.center,
    deadline: position.deadline,
    notes: position.notes,
    procedures,
    uexStatus: position.uexStatus,
    createdAt: position.createdAt.toISOString(),
    updatedAt: position.updatedAt.toISOString(),
  };
}

@Injectable()
export class PositionsService {
  constructor(
    @InjectRepository(Position) private readonly positions: Repository<Position>,
    @InjectRepository(Procedure) private readonly procedures: Repository<Procedure>,
  ) {}

  /** Las de plazo más reciente primero; las que no tienen plazo, al final. */
  async list(userId: string): Promise<PositionDto[]> {
    const positions = await this.positions
      .createQueryBuilder('position')
      .where({ userId })
      .orderBy('position.deadline', 'DESC', 'NULLS LAST')
      .addOrderBy('position.createdAt', 'DESC')
      .getMany();
    const procedures = await this.proceduresOf(positions.map((position) => position.id));
    return positions.map((position) => toPositionDto(position, procedures.get(position.id) ?? []));
  }

  async get(userId: string, id: string): Promise<PositionDto> {
    const position = await this.findOwned(userId, id);
    return toPositionDto(position, (await this.proceduresOf([id])).get(id) ?? []);
  }

  async create(userId: string, input: PositionData): Promise<PositionDto> {
    const position = await this.saveUnique(this.positions.create({ userId, ...input }));
    return toPositionDto(position, []);
  }

  async update(userId: string, id: string, input: PositionData): Promise<PositionDto> {
    const position = await this.findOwned(userId, id);
    await this.saveUnique(Object.assign(position, input));
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.findOwned(userId, id);
    if (await this.procedures.existsBy({ positionId: id })) {
      throw new ConflictException('La plaza tiene trámites: bórralos antes de borrar la plaza');
    }
    await this.positions.delete(id);
  }

  async findOwned(userId: string, id: string): Promise<Position> {
    const position = await this.positions.findOneBy({ id, userId });
    if (!position) throw new NotFoundException('Plaza no encontrada');
    return position;
  }

  /** Trámites de cada plaza, del más antiguo al más reciente. */
  private async proceduresOf(positionIds: string[]): Promise<Map<string, PositionProcedureDto[]>> {
    const byPosition = new Map<string, PositionProcedureDto[]>();
    if (positionIds.length === 0) return byPosition;
    const procedures = await this.procedures.find({
      where: { positionId: In(positionIds) },
      select: { id: true, positionId: true, kind: true, status: true, deadline: true },
      order: { createdAt: 'ASC' },
    });
    for (const { positionId, id, kind, status, deadline } of procedures) {
      byPosition.set(positionId, [
        ...(byPosition.get(positionId) ?? []),
        { id, kind, status, deadline },
      ]);
    }
    return byPosition;
  }

  private async saveUnique(position: Position): Promise<Position> {
    try {
      return await this.positions.save(position);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          statusCode: 409,
          message: `Ya tienes una plaza con el código ${position.code}`,
          issues: [{ path: 'code', message: 'Ya tienes una plaza con este código' }],
        });
      }
      throw error;
    }
  }
}
