import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.js';
import { UsersModule } from '../users/users.module.js';
import { AuthToken } from './auth-token.entity.js';
import { AuthTokensService } from './auth-tokens.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { OidcService } from './oidc.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { SessionGuard } from './session.guard.js';

@Module({
  imports: [
    UsersModule,
    TypeOrmModule.forFeature([AuthToken]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: { expiresIn: config.get('SESSION_TTL_DAYS', { infer: true }) * 24 * 60 * 60 },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthTokensService,
    OidcService,
    RateLimitService,
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [AuthService, RateLimitService],
})
export class AuthModule {}
