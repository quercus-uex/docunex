import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/user.entity.js';

/** Preferencias de la interfaz de un usuario (una fila, creada al guardar la primera). */
@Entity('user_preferences')
export class UserPreferences {
  @PrimaryColumn('uuid')
  userId: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn()
  user?: Relation<User>;

  /** Cuándo cerró la bienvenida de Inicio, o `null` si sigue a la vista. */
  @Column({ type: 'timestamptz', nullable: true })
  welcomeDismissedAt: Date | null;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
