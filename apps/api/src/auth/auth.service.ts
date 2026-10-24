import { BadRequestException, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { formatEmailDomains, isEmailDomainAllowed, type SessionUser } from '@docunex/shared';
import * as argon2 from 'argon2';
import type { Env } from '../config/env.js';
import { isUniqueViolation } from '../common/database-errors.js';
import {
  alreadyRegisteredMail,
  passwordChangedMail,
  pendingAccountMail,
  resetPasswordMail,
  verifyEmailMail,
} from '../mail/mail-templates.js';
import { MailService } from '../mail/mail.service.js';
import type { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { AuthTokensService } from './auth-tokens.service.js';
import { OidcError } from './oidc.service.js';

interface SessionPayload {
  sub: string;
  email: string;
  /** Versión de sesión del usuario al firmarla (`users.session_version`). Ausente = 0. */
  ver?: number;
}

/** Lo necesario para firmar una sesión. */
export type SessionSubject = SessionUser & { sessionVersion: number };

export type LoginResult =
  { status: 'ok'; user: SessionSubject } | { status: 'invalid' } | { status: 'unverified' };

export type VerifyEmailResult =
  | { status: 'ok'; user: SessionSubject }
  | { status: 'invalid_link' }
  | { status: 'wrong_password' };

/** Identidad que devuelve el proveedor de inicio de sesión único, ya comprobada. */
export interface SsoIdentity {
  subject: string;
  email: string;
}

function toSubject(user: Pick<User, 'id' | 'email' | 'sessionVersion'>): SessionSubject {
  return { id: user.id, email: user.email, sessionVersion: user.sessionVersion };
}

@Injectable()
export class AuthService implements OnModuleDestroy {
  private readonly logger = new Logger(AuthService.name);
  // Para que un correo inexistente tarde lo mismo que una contraseña incorrecta.
  private dummyHash?: Promise<string>;
  /** Envíos de correo en curso que la respuesta no espera (ver `inBackground`). */
  private readonly background = new Set<Promise<void>>();

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly tokens: AuthTokensService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Dominios con los que se puede crear una cuenta. */
  get allowedDomains(): string[] {
    return this.config.get('ALLOWED_EMAIL_DOMAINS', { infer: true });
  }

  private link(path: string, token?: string): string {
    const base = this.config.get('APP_URL', { infer: true });
    return token ? `${base}${path}?token=${encodeURIComponent(token)}` : `${base}${path}`;
  }

  /**
   * Hace el trabajo sin que la respuesta lo espere, para que lo que tarda (crear un token, hablar con
   * el servidor de correo) no revele si la cuenta existe. Los errores se registran.
   */
  private inBackground(what: string, task: () => Promise<void>): void {
    const promise: Promise<void> = task()
      .catch((error: unknown) => this.logger.error(`${what}: ${String(error)}`))
      .finally(() => this.background.delete(promise));
    this.background.add(promise);
  }

  /** Espera a que acaben los envíos en segundo plano (pruebas y apagado). */
  async settle(): Promise<void> {
    while (this.background.size > 0) await Promise.all(this.background);
  }

  async onModuleDestroy(): Promise<void> {
    await this.settle();
  }

  private async verifyAgainstDummy(password: string): Promise<void> {
    this.dummyHash ??= argon2.hash('docunex-dummy-password');
    await argon2.verify(await this.dummyHash, password);
  }

  async login(email: string, password: string): Promise<LoginResult> {
    const user = await this.users.findByEmailWithPassword(email);
    if (!user?.passwordHash) {
      await this.verifyAgainstDummy(password);
      return { status: 'invalid' };
    }
    if (!(await argon2.verify(user.passwordHash, password))) return { status: 'invalid' };
    // Solo se dice que falta confirmar el correo a quien sabe la contraseña.
    if (!user.emailVerifiedAt) return { status: 'unverified' };
    return { status: 'ok', user: toSubject(user) };
  }

  signSession(user: SessionSubject): Promise<string> {
    const payload: SessionPayload = { sub: user.id, email: user.email, ver: user.sessionVersion };
    return this.jwt.signAsync(payload);
  }

  /**
   * Devuelve el usuario si el token es válido, el usuario sigue existiendo y la sesión no se ha
   * invalidado después (cambio de contraseña).
   */
  async verifySession(token: string): Promise<SessionUser | null> {
    let payload: SessionPayload;
    try {
      payload = await this.jwt.verifyAsync<SessionPayload>(token);
    } catch {
      return null;
    }
    // Sin `sub`, TypeORM buscaría sin condición y devolvería cualquier usuario.
    if (typeof payload.sub !== 'string') return null;
    const user = await this.users.findById(payload.sub);
    if (!user || user.sessionVersion !== (payload.ver ?? 0)) return null;
    return { id: user.id, email: user.email };
  }

  /**
   * Alta con correo y contraseña. La respuesta es la misma exista o no el correo (y tarda lo mismo:
   * los correos se envían en segundo plano). Si ya tiene cuenta, se le escribe; si la cuenta está sin
   * confirmar, no se toca su contraseña (la pudo poner otra persona para quedarse la cuenta).
   */
  async register(email: string, password: string): Promise<void> {
    if (!isEmailDomainAllowed(email, this.allowedDomains)) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Datos no válidos',
        issues: [
          {
            path: 'email',
            message: `Usa tu correo de la UEx (${formatEmailDomains(this.allowedDomains)})`,
          },
        ],
      });
    }
    const passwordHash = await argon2.hash(password);
    let existing = await this.users.findByEmail(email);
    if (!existing) {
      try {
        const user = await this.users.createUnverified(email, passwordHash);
        this.inBackground('Correo de confirmación', () => this.sendVerification(user.id, email));
        return;
      } catch (error) {
        // Otra petición lo ha creado a la vez.
        if (!isUniqueViolation(error)) throw error;
        existing = await this.users.findByEmail(email);
        if (!existing) throw error;
      }
    }
    const account = existing;
    this.inBackground('Aviso de registro repetido', () => this.notifyExistingAccount(account));
  }

  /**
   * A quien se registra con un correo que ya tiene cuenta. Si está confirmada, se le recuerda cómo
   * entrar. Si no, se le manda un enlace para elegir contraseña (que confirma el correo): quien abrió
   * la cuenta pudo ser otra persona, y confirmar exige saber su contraseña.
   */
  private async notifyExistingAccount(user: User): Promise<void> {
    if (user.emailVerifiedAt) {
      await this.mail.send({
        to: user.email,
        ...alreadyRegisteredMail(this.link('/login'), this.link('/recuperar')),
      });
      return;
    }
    const token = await this.tokens.issue(user.id, 'reset_password');
    await this.mail.send({
      to: user.email,
      ...pendingAccountMail(this.link('/restablecer', token), this.link('/login')),
    });
  }

  /** Reenvía el enlace de confirmación si la cuenta existe y no está confirmada. */
  async resendVerification(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (user && !user.emailVerifiedAt) {
      this.inBackground('Correo de confirmación', () => this.sendVerification(user.id, email));
    }
  }

  private async sendVerification(userId: string, email: string): Promise<void> {
    const token = await this.tokens.issue(userId, 'verify_email');
    await this.mail.send({ to: email, ...verifyEmailMail(this.link('/verificar', token)) });
  }

  /** Correo de la cuenta de un enlace de confirmación válido, sin gastarlo (límite de intentos). */
  async verificationEmail(token: string): Promise<string | null> {
    const userId = await this.tokens.peek(token, 'verify_email');
    if (!userId) return null;
    return (await this.users.findById(userId))?.email ?? null;
  }

  /**
   * Confirma el correo con el enlace y la contraseña elegida al registrarse: el enlace prueba que se
   * lee el buzón y la contraseña, que quien confirma es quien creó la cuenta (si no, alguien podría
   * registrar un correo ajeno y esperar a que su titular abra el enlace). Con la contraseña mal, el
   * enlace sigue valiendo. Devuelve el usuario para abrirle la sesión.
   */
  async verifyEmail(token: string, password: string): Promise<VerifyEmailResult> {
    const userId = await this.tokens.peek(token, 'verify_email');
    const user = userId ? await this.users.findByIdWithPassword(userId) : null;
    // Sin contraseña (vinculada después con la cuenta de la UEx) ya no hay nada que confirmar.
    if (!user?.passwordHash) return { status: 'invalid_link' };
    if (!(await argon2.verify(user.passwordHash, password))) return { status: 'wrong_password' };
    if ((await this.tokens.consume(token, 'verify_email')) !== user.id) {
      return { status: 'invalid_link' };
    }
    await this.users.markVerified(user.id);
    return { status: 'ok', user: toSubject(user) };
  }

  /**
   * Envía el enlace para elegir otra contraseña, si la cuenta existe. En segundo plano, para que el
   * tiempo de respuesta no revele si existe.
   */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (!user) return;
    this.inBackground('Correo de recuperación', async () => {
      const token = await this.tokens.issue(user.id, 'reset_password');
      await this.mail.send({ to: email, ...resetPasswordMail(this.link('/restablecer', token)) });
    });
  }

  /**
   * Pone la contraseña nueva con el enlace del correo, que además confirma el correo. Cierra las
   * demás sesiones y devuelve el usuario para abrirle una nueva.
   */
  async resetPassword(token: string, password: string): Promise<SessionSubject | null> {
    const userId = await this.tokens.consume(token, 'reset_password');
    if (!userId) return null;
    const sessionVersion = await this.users.setPassword(userId, await argon2.hash(password), {
      verify: true,
    });
    const user = await this.users.findById(userId);
    return user ? { ...toSubject(user), sessionVersion } : null;
  }

  /** Cambia la contraseña. Cierra las demás sesiones; devuelve lo necesario para renovar la actual. */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<SessionSubject> {
    const user = await this.users.findByIdWithPassword(userId);
    if (!user?.passwordHash) {
      throw new BadRequestException(
        'Tu cuenta no tiene contraseña: entras con la cuenta de la UEx. Si quieres una, usa «¿Has olvidado tu contraseña?» en la página de inicio de sesión.',
      );
    }
    if (!(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Datos no válidos',
        issues: [{ path: 'currentPassword', message: 'La contraseña actual no es correcta' }],
      });
    }
    const sessionVersion = await this.users.setPassword(userId, await argon2.hash(newPassword));
    await this.mail.send({ to: user.email, ...passwordChangedMail(this.link('/recuperar')) });
    return { ...toSubject(user), sessionVersion };
  }

  /**
   * Inicio de sesión único: busca la cuenta vinculada, o la del mismo correo (y la vincula), o la
   * crea. El correo ya viene confirmado y en un dominio permitido. Si la cuenta del correo ya está
   * vinculada a otra identidad, no se cambia: lo tiene que revisar soporte.
   */
  async loginWithSso(identity: SsoIdentity): Promise<SessionSubject> {
    const linked = await this.users.findByOidcSubject(identity.subject);
    if (linked) return toSubject(linked);
    const byEmail = await this.users.findByEmail(identity.email);
    if (byEmail) {
      if (!(await this.users.linkSso(byEmail, identity.subject))) {
        this.logger.warn(
          `Inicio de sesión único rechazado: la cuenta ${identity.email} ya está vinculada a otra identidad`,
        );
        throw new OidcError('conflict', 'La cuenta ya está vinculada a otra identidad');
      }
      this.logger.log(`Cuenta ${identity.email} vinculada con el inicio de sesión único`);
      return toSubject(byEmail);
    }
    try {
      return toSubject(await this.users.createFromSso(identity.email, identity.subject));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Dos inicios de sesión a la vez: el otro la ha creado.
      const user = await this.users.findByEmail(identity.email);
      if (!user) throw error;
      return toSubject(user);
    }
  }
}
