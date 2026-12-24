import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { emailSchema, isEmailDomainAllowed } from '@docunex/shared';
import * as client from 'openid-client';
import type { Env } from '../config/env.js';
import type { SsoIdentity } from './auth.service.js';

/** Cookie con el estado del inicio de sesión único mientras se está en el proveedor. */
export const OIDC_STATE_COOKIE = 'docunex_oidc';
export const OIDC_STATE_TTL_SECONDS = 10 * 60;

/**
 * Motivo por el que no se pudo entrar; la web lo traduce a un mensaje (`/login?sso=…`). `conflict`:
 * la cuenta de ese correo ya está vinculada a otra identidad del proveedor.
 */
export type OidcErrorCode = 'state' | 'email' | 'domain' | 'provider' | 'conflict';

export class OidcError extends Error {
  constructor(
    readonly code: OidcErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OidcError';
  }
}

interface OidcState {
  typ: 'oidc';
  state: string;
  nonce: string;
  verifier: string;
}

/**
 * Inicio de sesión único con OpenID Connect (flujo de código de autorización con PKCE). El estado,
 * el nonce y el verificador PKCE viajan en una cookie firmada de vida corta.
 */
@Injectable()
export class OidcService {
  private readonly logger = new Logger(OidcService.name);
  private discovered?: Promise<client.Configuration>;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly jwt: JwtService,
  ) {}

  get enabled(): boolean {
    return Boolean(
      this.config.get('OIDC_ISSUER', { infer: true }) &&
      this.config.get('OIDC_CLIENT_ID', { infer: true }),
    );
  }

  get label(): string {
    return this.config.get('OIDC_LABEL', { infer: true });
  }

  /** Dirección de vuelta que hay que registrar en el proveedor. */
  get redirectUri(): string {
    return `${this.config.get('APP_URL', { infer: true })}/api/auth/oidc/callback`;
  }

  /** La cookie de estado se firma con un secreto derivado: no sirve como sesión ni al revés. */
  private get stateSecret(): string {
    return `${this.config.get('JWT_SECRET', { infer: true })}:oidc-state`;
  }

  private configuration(): Promise<client.Configuration> {
    this.discovered ??= client
      .discovery(
        new URL(this.config.get('OIDC_ISSUER', { infer: true }) ?? ''),
        this.config.get('OIDC_CLIENT_ID', { infer: true }) ?? '',
        this.config.get('OIDC_CLIENT_SECRET', { infer: true }),
      )
      .catch((error: unknown) => {
        // Que lo vuelva a intentar en el siguiente inicio de sesión.
        this.discovered = undefined;
        throw error;
      });
    return this.discovered;
  }

  /** Dirección del proveedor a la que redirigir y valor de la cookie de estado. */
  async start(): Promise<{ url: string; cookie: string }> {
    const configuration = await this.configuration();
    const verifier = client.randomPKCECodeVerifier();
    const state: OidcState = {
      typ: 'oidc',
      state: client.randomState(),
      nonce: client.randomNonce(),
      verifier,
    };
    const url = client.buildAuthorizationUrl(configuration, {
      redirect_uri: this.redirectUri,
      scope: 'openid email profile',
      code_challenge: await client.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state: state.state,
      nonce: state.nonce,
    });
    const cookie = await this.jwt.signAsync(state, {
      secret: this.stateSecret,
      expiresIn: OIDC_STATE_TTL_SECONDS,
    });
    return { url: url.href, cookie };
  }

  /**
   * Vuelta del proveedor: canjea el código, comprueba estado y nonce, y devuelve la identidad si el
   * correo está confirmado y es de un dominio permitido.
   */
  async finish(search: string, cookie: string | undefined): Promise<SsoIdentity> {
    const state = await this.readState(cookie);
    let claims: Record<string, unknown>;
    let subject: string;
    try {
      const configuration = await this.configuration();
      const callbackUrl = new URL(this.redirectUri);
      callbackUrl.search = search;
      const tokens = await client.authorizationCodeGrant(configuration, callbackUrl, {
        pkceCodeVerifier: state.verifier,
        expectedState: state.state,
        expectedNonce: state.nonce,
        idTokenExpected: true,
      });
      const idClaims = tokens.claims();
      if (!idClaims) throw new Error('El proveedor no ha devuelto un id_token');
      subject = idClaims.sub;
      claims = { ...idClaims };
      // Algunos proveedores solo dan el correo en userinfo.
      if (typeof claims.email !== 'string') {
        claims = {
          ...claims,
          ...(await client.fetchUserInfo(configuration, tokens.access_token, subject)),
        };
      }
    } catch (error) {
      this.logger.warn(`Inicio de sesión único fallido: ${String(error)}`);
      throw new OidcError('provider', 'El proveedor de identidad no ha validado el acceso');
    }

    const email = emailSchema.safeParse(claims.email);
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    if (!email.success || !verified) {
      throw new OidcError('email', 'El proveedor no ha facilitado un correo confirmado');
    }
    if (
      !isEmailDomainAllowed(email.data, this.config.get('ALLOWED_EMAIL_DOMAINS', { infer: true }))
    ) {
      throw new OidcError('domain', 'El correo no es de un dominio permitido');
    }
    return { subject, email: email.data };
  }

  private async readState(cookie: string | undefined): Promise<OidcState> {
    if (!cookie) throw new OidcError('state', 'Falta el estado del inicio de sesión');
    try {
      const state = await this.jwt.verifyAsync<OidcState>(cookie, { secret: this.stateSecret });
      if (state.typ !== 'oidc') throw new Error('No es un estado de OpenID Connect');
      return state;
    } catch {
      throw new OidcError('state', 'El inicio de sesión ha caducado; vuelve a intentarlo');
    }
  }
}
