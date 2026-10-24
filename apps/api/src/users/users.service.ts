import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { IsNull, Repository } from 'typeorm';
import { User } from './user.entity.js';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email });
  }

  findByOidcSubject(subject: string): Promise<User | null> {
    return this.users.findOneBy({ oidcSubject: subject });
  }

  /** Incluye `passwordHash`, que por defecto no se selecciona. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();
  }

  /** Incluye `passwordHash`, que por defecto no se selecciona. */
  findByIdWithPassword(id: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id })
      .getOne();
  }

  /**
   * Crea el usuario o, si ya existe, le cambia la contraseña (comando `user:create`). Se da por
   * confirmado: lo crea quien administra la instalación.
   */
  async upsertWithPassword(
    email: string,
    password: string,
  ): Promise<{ user: User; created: boolean }> {
    const passwordHash = await argon2.hash(password);
    const existing = await this.users.findOneBy({ email });
    if (existing) {
      await this.setPassword(existing.id, passwordHash, { verify: true });
      return { user: existing, created: false };
    }
    const user = await this.users.save(
      this.users.create({ email, passwordHash, emailVerifiedAt: new Date() }),
    );
    return { user, created: true };
  }

  /** Alta desde el formulario de registro: sin confirmar hasta que abra el enlace del correo. */
  createUnverified(email: string, passwordHash: string): Promise<User> {
    return this.users.save(this.users.create({ email, passwordHash, emailVerifiedAt: null }));
  }

  /** Alta desde el inicio de sesión único: el proveedor ya ha confirmado el correo. */
  createFromSso(email: string, oidcSubject: string): Promise<User> {
    return this.users.save(
      this.users.create({ email, passwordHash: null, emailVerifiedAt: new Date(), oidcSubject }),
    );
  }

  /**
   * Cambia la contraseña e invalida las sesiones abiertas (incrementa `sessionVersion`).
   * Devuelve la nueva versión de sesión. Con `verify`, además da el correo por confirmado.
   */
  async setPassword(
    id: string,
    passwordHash: string,
    { verify = false }: { verify?: boolean } = {},
  ): Promise<number> {
    const result = await this.users
      .createQueryBuilder()
      .update(User)
      .set({
        passwordHash,
        sessionVersion: () => 'session_version + 1',
        ...(verify && { emailVerifiedAt: () => 'COALESCE(email_verified_at, now())' }),
      })
      .where('id = :id', { id })
      .returning(['sessionVersion'])
      .execute();
    const rows = result.raw as { session_version: number }[];
    return rows[0]?.session_version ?? 0;
  }

  /**
   * Cambia la contraseña de una cuenta sin confirmar (alguien vuelve a registrarse con el correo):
   * gana el último registro, y solo quien reciba el correo podrá confirmarlo.
   */
  async replaceUnverifiedPassword(id: string, passwordHash: string): Promise<void> {
    await this.users.update({ id, emailVerifiedAt: IsNull() }, { passwordHash });
  }

  async markVerified(id: string): Promise<void> {
    await this.users
      .createQueryBuilder()
      .update(User)
      .set({ emailVerifiedAt: () => 'COALESCE(email_verified_at, now())' })
      .where('id = :id', { id })
      .execute();
  }

  /**
   * Vincula la cuenta con el inicio de sesión único. Si el correo no estaba confirmado, la contraseña
   * la pudo poner otra persona: se borra (podrá crear otra con «¿Has olvidado tu contraseña?»).
   */
  async linkSso(user: User, oidcSubject: string): Promise<void> {
    await this.users.update(user.id, {
      oidcSubject,
      emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
      ...(!user.emailVerifiedAt && { passwordHash: null }),
    });
  }

  async delete(id: string): Promise<void> {
    await this.users.delete(id);
  }
}
