import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { Merit } from '../merits/merit.entity.js';
import { Procedure } from './procedure.entity.js';

/** Mérito seleccionado en una solicitud PCI. Si se borra el mérito, sale de la selección. */
@Entity('procedure_merits')
export class ProcedureMerit {
  @PrimaryColumn('uuid')
  procedureId: string;

  @PrimaryColumn('uuid')
  @Index()
  meritId: string;

  @ManyToOne(() => Procedure, (procedure) => procedure.merits, { onDelete: 'CASCADE' })
  @JoinColumn()
  procedure?: Relation<Procedure>;

  @ManyToOne(() => Merit, { onDelete: 'CASCADE' })
  @JoinColumn()
  merit?: Relation<Merit>;

  /** Orden manual; dentro de cada apartado del CV se respeta el orden relativo. */
  @Column({ type: 'integer' })
  position: number;
}
