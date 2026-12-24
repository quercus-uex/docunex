import type { DisabilityDegree, Relationship } from '@docunex/shared';
import { Column, Entity } from 'typeorm';
import { UserOwnedEntity } from '../common/user-owned.entity.js';

/** Familiar del usuario (impreso de datos administrativos y Modelo 145). Se edita con el perfil. */
@Entity('family_members')
export class FamilyMember extends UserOwnedEntity {
  @Column({ type: 'varchar', length: 150 })
  lastNames: string;

  @Column({ type: 'varchar', length: 100 })
  firstName: string;

  @Column({ type: 'varchar', length: 16 })
  relationship: Relationship;

  @Column({ type: 'date', nullable: true })
  birthDate: string | null;

  @Column({ type: 'boolean', default: false })
  dependent: boolean;

  @Column({ type: 'boolean', default: false })
  livesWithYou: boolean;

  @Column({ type: 'varchar', length: 16, default: 'none' })
  disability: DisabilityDegree;

  @Column({ type: 'boolean', default: false })
  reducedMobility: boolean;

  @Column({ type: 'date', nullable: true })
  adoptionDate: string | null;

  @Column({ type: 'boolean', default: false })
  exclusiveCustody: boolean;

  @Column({ type: 'smallint', nullable: true })
  cohabitingDescendants: number | null;

  @Column({ type: 'integer' })
  position: number;
}
