import type { Citizenship, MaritalStatus, SocialSecurityRegime, TaxData } from '@docunex/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Document } from '../documents/document.entity.js';
import { User } from '../users/user.entity.js';

/**
 * Datos personales (1:1 con el usuario) que rellenan el Anexo III y los impresos de contratación.
 * Todos opcionales hasta generar.
 */
@Entity('profiles')
export class Profile {
  @PrimaryColumn('uuid')
  userId: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn()
  user?: Relation<User>;

  @Column({ type: 'varchar', length: 150, nullable: true })
  lastNames: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  firstName: string | null;

  @Column({ type: 'varchar', length: 9, nullable: true })
  dni: string | null;

  @Column({ type: 'date', nullable: true })
  birthDate: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 5, nullable: true })
  postalCode: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  province: string | null;

  @Column({ type: 'varchar', length: 320, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  /** Texto del campo "Titulación" del Anexo III. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  degree: string | null;

  /** Departamento de la UEx, para filtrar las plazas de la web de la universidad. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  department: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  landline: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  nationality: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  citizenship: Citizenship | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  passport: string | null;

  /** Lugar y fecha de expedición del DNI. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  idIssuePlace: string | null;

  @Column({ type: 'date', nullable: true })
  idIssueDate: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  birthPlace: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  birthProvince: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  maritalStatus: MaritalStatus | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  degreeUniversity: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  socialSecurityRegime: SocialSecurityRegime | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  socialSecurityNumber: string | null;

  @Column({ type: 'varchar', length: 34, nullable: true })
  iban: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  bankName: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  bankBranchAddress: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bankBranchCity: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bankBranchProvince: string | null;

  @Column({ type: 'varchar', length: 5, nullable: true })
  bankBranchPostalCode: string | null;

  /** Datos del Modelo 145 (IRPF); `null` hasta que se rellenan. */
  @Column({ type: 'jsonb', nullable: true })
  tax: TaxData | null;

  /** Copia del DNI (bloque 2 del expediente). */
  @Column({ type: 'uuid', nullable: true })
  idDocumentId: string | null;

  @ManyToOne(() => Document, { onDelete: 'SET NULL' })
  @JoinColumn()
  idDocument?: Relation<Document> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
