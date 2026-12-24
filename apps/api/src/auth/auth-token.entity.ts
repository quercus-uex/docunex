import { Column, Entity, Index } from 'typeorm';
import { UserOwnedEntity } from '../common/user-owned.entity.js';

export type AuthTokenPurpose = 'verify_email' | 'reset_password';

/** Token de un solo uso enviado por correo. Solo se guarda su hash (sha256). */
@Entity('auth_tokens')
export class AuthToken extends UserOwnedEntity {
  @Column({ type: 'varchar', length: 16 })
  purpose: AuthTokenPurpose;

  @Index({ unique: true })
  @Column({ type: 'char', length: 64 })
  tokenHash: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;
}
