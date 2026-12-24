import type { PackageFileRole } from '@docunex/shared';
import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, type Relation } from 'typeorm';
import { Package } from './package.entity.js';

/** Fichero de un expediente generado, en el orden en que se adjunta en RedSara. */
@Entity('package_files')
export class PackageFile {
  @PrimaryColumn('uuid')
  packageId: string;

  /** Posición del fichero en el expediente (0, 1…). */
  @PrimaryColumn('smallint')
  index: number;

  @ManyToOne(() => Package, (pkg) => pkg.files, { onDelete: 'CASCADE' })
  @JoinColumn()
  package?: Relation<Package>;

  /** Nombre con el que se descarga. */
  @Column({ type: 'varchar', length: 255 })
  filename: string;

  @Column({ type: 'varchar', length: 16 })
  role: PackageFileRole;

  @Column({ type: 'varchar', length: 500 })
  storageKey: string;

  @Column({ type: 'integer' })
  size: number;

  @Column({ type: 'integer' })
  pageCount: number;
}
