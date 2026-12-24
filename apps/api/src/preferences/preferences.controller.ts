import { type PreferencesDto, type SessionUser, updatePreferencesSchema } from '@docunex/shared';
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { z } from 'zod';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { UserPreferences } from './user-preferences.entity.js';

function toDto(preferences: UserPreferences | null): PreferencesDto {
  return { welcomeDismissed: preferences?.welcomeDismissedAt != null };
}

/** Preferencias de la interfaz que se recuerdan en cualquier navegador. */
@Controller('preferences')
export class PreferencesController {
  constructor(
    @InjectRepository(UserPreferences) private readonly preferences: Repository<UserPreferences>,
  ) {}

  @Get()
  async get(@CurrentUser() user: SessionUser): Promise<PreferencesDto> {
    return toDto(await this.preferences.findOneBy({ userId: user.id }));
  }

  @Patch()
  async update(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(updatePreferencesSchema))
    body: z.output<typeof updatePreferencesSchema>,
  ): Promise<PreferencesDto> {
    const current =
      (await this.preferences.findOneBy({ userId: user.id })) ??
      this.preferences.create({ userId: user.id, welcomeDismissedAt: null });
    if (body.welcomeDismissed !== undefined) {
      current.welcomeDismissedAt = body.welcomeDismissed
        ? (current.welcomeDismissedAt ?? new Date())
        : null;
    }
    return toDto(await this.preferences.save(current));
  }
}
