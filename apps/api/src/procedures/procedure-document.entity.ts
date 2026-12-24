import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { Document } from '../documents/document.entity.js';
import { Procedure } from './procedure.entity.js';

/**
 * Documento aportado en un hueco de un trámite: el bloque 5 (`requirements`) de una solicitud PCI,
 * el DNI o la vida laboral de una formalización del contrato…
 */
@Entity('procedure_documents')
export class ProcedureDocument {
  @PrimaryColumn('uuid')
  procedureId: string;

  /** Hueco del tipo de trámite (`PROCEDURE_SLOTS` de `@docunex/shared`). */
  @PrimaryColumn({ type: 'varchar', length: 32 })
  slot: string;

  @PrimaryColumn('uuid')
  @Index()
  documentId: string;

  @ManyToOne(() => Procedure, (procedure) => procedure.documents, { onDelete: 'CASCADE' })
  @JoinColumn()
  procedure?: Relation<Procedure>;

  /** Como en `merit_documents`: impide borrar el documento, salvo al borrar el usuario. */
  @ManyToOne(() => Document, { onDelete: 'NO ACTION', deferrable: 'INITIALLY DEFERRED' })
  @JoinColumn()
  document?: Relation<Document>;

  /** Orden dentro del hueco. */
  @Column({ type: 'integer' })
  position: number;
}
