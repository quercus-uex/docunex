import { Column, Entity } from 'typeorm';
import { UserOwnedEntity } from '../common/user-owned.entity.js';

/** Mensaje de "¿Algo no funciona?": se lee con `pnpm feedback:list`. Se borra con el usuario. */
@Entity('feedback')
export class Feedback extends UserOwnedEntity {
  @Column({ type: 'text' })
  message: string;

  /** Ruta de la web desde la que se envió. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  route: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  userAgent: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  appVersion: string | null;

  /** El usuario acepta que le escriban a su correo. */
  @Column({ type: 'boolean', default: false })
  contactOk: boolean;
}
