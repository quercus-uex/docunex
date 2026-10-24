import type { ProcedureKind, ProcedureStatus } from '@docunex/shared';
import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, type Relation } from 'typeorm';
import { UserOwnedEntity } from '../common/user-owned.entity.js';
import { Position } from '../positions/position.entity.js';
import { ProcedureDocument } from './procedure-document.entity.js';
import { ProcedureMerit } from './procedure-merit.entity.js';
import { RegistryEntry } from './registry-entry.entity.js';

/** Trámite (solicitud de plaza, formalización del contrato…) de una plaza. */
@Entity('procedures')
export class Procedure extends UserOwnedEntity {
  /** Tipo de trámite (varchar validado en la aplicación, como `documents.kind`). */
  @Column({ type: 'varchar', length: 32 })
  kind: ProcedureKind;

  @Index()
  @Column('uuid')
  positionId: string;

  /**
   * Una plaza con trámites no se puede borrar. Diferida, como `merit_documents`, para que borrar el
   * usuario (que borra en cascada plazas y trámites a la vez) funcione.
   */
  @ManyToOne(() => Position, { onDelete: 'NO ACTION', deferrable: 'INITIALLY DEFERRED' })
  @JoinColumn()
  position?: Relation<Position>;

  @Column({ type: 'varchar', length: 16, default: 'draft' })
  status: ProcedureStatus;

  /** Fecha que figura en los impresos (Anexo III y portada del CV, solicitud de formalización…). */
  @Column({ type: 'date', nullable: true })
  date: string | null;

  /** Fin del plazo para presentarlo. */
  @Column({ type: 'date', nullable: true })
  deadline: string | null;

  /** Textos para RedSara. */
  @Column({ type: 'text' })
  expone: string;

  @Column({ type: 'text' })
  solicita: string;

  /** Datos propios del tipo de trámite, validados con su esquema de `@docunex/shared`. */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  data: Record<string, unknown>;

  @OneToMany(() => ProcedureMerit, (link) => link.procedure)
  merits?: Relation<ProcedureMerit>[];

  @OneToMany(() => ProcedureDocument, (link) => link.procedure)
  documents?: Relation<ProcedureDocument>[];

  @OneToMany(() => RegistryEntry, (entry) => entry.procedure)
  registryEntries?: Relation<RegistryEntry>[];
}
