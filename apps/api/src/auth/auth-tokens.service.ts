import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { LessThan, MoreThan, Repository } from 'typeorm';
import { AuthToken, type AuthTokenPurpose } from './auth-token.entity.js';

const HOUR = 60 * 60 * 1000;

/** Validez de cada tipo de enlace. */
export const TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = {
  verify_email: 24 * HOUR,
  reset_password: HOUR,
};

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Tokens de un solo uso para los enlaces de los correos. En la base de datos, solo su hash. */
@Injectable()
export class AuthTokensService {
  constructor(@InjectRepository(AuthToken) private readonly tokens: Repository<AuthToken>) {}

  /**
   * Crea un token y devuelve su valor en claro (el que va en el enlace). Los enlaces anteriores del
   * mismo tipo para ese usuario dejan de valer: solo sirve el último que se ha enviado.
   */
  async issue(userId: string, purpose: AuthTokenPurpose): Promise<string> {
    // De paso, limpia los vencidos.
    await this.tokens.delete({ expiresAt: LessThan(new Date()) });
    await this.tokens.delete({ userId, purpose });
    const token = randomBytes(32).toString('base64url');
    await this.tokens.insert({
      userId,
      purpose,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS[purpose]),
    });
    return token;
  }

  /** Usuario del token si es válido, sin gastarlo. */
  async peek(token: string, purpose: AuthTokenPurpose): Promise<string | null> {
    const found = await this.tokens.findOneBy({
      tokenHash: hashToken(token),
      purpose,
      expiresAt: MoreThan(new Date()),
    });
    return found?.userId ?? null;
  }

  /**
   * Gasta el token: si es válido, borra todos los del mismo tipo de ese usuario (los enlaces
   * anteriores dejan de valer) y devuelve el usuario. Si no existe, ya se usó o venció, `null`.
   */
  async consume(token: string, purpose: AuthTokenPurpose): Promise<string | null> {
    // En una CTE para que TypeORM devuelva las filas (con DELETE devuelve [filas, número]).
    const rows: { user_id: string }[] = await this.tokens.query(
      `WITH used AS (
         DELETE FROM auth_tokens WHERE token_hash = $1 AND purpose = $2 AND expires_at > now()
         RETURNING user_id
       ) SELECT user_id FROM used`,
      [hashToken(token), purpose],
    );
    const userId = rows[0]?.user_id;
    if (!userId) return null;
    await this.tokens.delete({ userId, purpose });
    return userId;
  }
}
