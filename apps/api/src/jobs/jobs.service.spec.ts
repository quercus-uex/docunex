import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { runsJobs, servesHttp } from '../config/process-role.js';
import { JobsService } from './jobs.service.js';

function jobsFor(role: Env['PROCESS_ROLE']): JobsService {
  const values: Partial<Env> = {
    PROCESS_ROLE: role,
    DATABASE_URL: 'postgres://docunex:docunex@127.0.0.1:1/ninguna',
  };
  const config = { get: (name: keyof Env) => values[name] } as unknown as ConfigService<Env, true>;
  return new JobsService(config);
}

describe('papel del proceso', () => {
  it.each([
    ['all', true, true],
    ['api', true, false],
    ['worker', false, true],
  ] as const)('%s: HTTP %s, trabajos %s', (role, http, jobs) => {
    expect(servesHttp(role)).toBe(http);
    expect(runsJobs(role)).toBe(jobs);
    expect(jobsFor(role).processesJobs).toBe(jobs);
  });

  it('un proceso solo de API no registra procesadores de colas', async () => {
    const jobs = jobsFor('api');
    // Sin arrancar la cola: si intentara registrar el procesador, fallaría al no estar iniciada.
    const handler = vi.fn();
    await expect(jobs.work('cola', handler)).resolves.toBeUndefined();
    expect(handler).not.toHaveBeenCalled();
  });

  it('un proceso solo de API no busca trabajos interrumpidos', () => {
    const task = vi.fn(() => Promise.resolve());
    jobsFor('api').every('limpieza', 1000, task);
    expect(task).not.toHaveBeenCalled();
  });
});
