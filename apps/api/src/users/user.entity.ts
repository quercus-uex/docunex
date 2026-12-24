import { Column, Entity, Index } from 'typeorm';
import { TimestampedEntity } from '../common/timestamped.entity.js';

@Entity('users')
export class User extends TimestampedEntity {
  @Column({ type: 'varchar', length: 320, unique: true })
  email: string;

  /** `null` si solo entra con la cuenta de la UEx (inicio de sesión único). */
  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  passwordHash: string | null;

  /** Cuándo confirmó el correo. Sin confirmarlo no puede iniciar sesión. */
  @Column({ type: 'timestamptz', nullable: true })
  emailVerifiedAt: Date | null;

  /**
   * Versión de las sesiones: va dentro de cada sesión y se incrementa al cambiar o restablecer la
   * contraseña, lo que invalida las sesiones abiertas antes.
   */
  @Column({ type: 'integer', default: 0 })
  sessionVersion: number;

  /** Identificador (`sub`) en el proveedor de inicio de sesión único, si la cuenta está vinculada. */
  @Index({ unique: true, where: 'oidc_subject IS NOT NULL' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  oidcSubject: string | null;
}
