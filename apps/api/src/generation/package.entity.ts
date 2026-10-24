import type { PackageBlockLayout, PackageStatus, ValidationIssue } from '@docunex/shared';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  type Relation,
  Unique,
} from 'typeorm';
import { UserOwnedEntity } from '../common/user-owned.entity.js';
import { Procedure } from '../procedures/procedure.entity.js';
import { PackageDocument } from './package-document.entity.js';
import { PackageFile } from './package-file.entity.js';
import type { GenerationSnapshot } from './snapshot.js';

/**
 * Expediente generado de un trámite: uno o varios ficheros. Cada generación crea una versión nueva.
 */
@Entity('packages')
@Unique(['procedureId', 'version'])
export class Package extends UserOwnedEntity {
  @Index()
  @Column('uuid')
  procedureId: string;

  @ManyToOne(() => Procedure, { onDelete: 'CASCADE' })
  @JoinColumn()
  procedure?: Relation<Procedure>;

  @Column({ type: 'integer' })
  version: number;

  @Column({ type: 'varchar', length: 16, default: 'queued' })
  status: PackageStatus;

  @Column({ type: 'varchar', length: 255, nullable: true })
  progress: string | null;

  /** Suma de todos los ficheros. */
  @Column({ type: 'integer', nullable: true })
  size: number | null;

  /** Páginas del fichero principal. */
  @Column({ type: 'integer', nullable: true })
  pageCount: number | null;

  /** Estructura del fichero principal. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  layout: PackageBlockLayout[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  errors: ValidationIssue[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  warnings: ValidationIssue[];

  /** Copia de todo lo que se usó para generar: perfil, plaza, textos, méritos y documentos. */
  @Column({ type: 'jsonb', nullable: true })
  snapshot: GenerationSnapshot | null;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @OneToMany(() => PackageFile, (file) => file.package)
  files?: Relation<PackageFile>[];

  @OneToMany(() => PackageDocument, (document) => document.package)
  documents?: Relation<PackageDocument>[];
}
