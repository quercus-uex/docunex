import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createZip } from './zip.js';

describe('createZip', () => {
  it('crea un ZIP que se puede descomprimir, con nombres UTF-8', async () => {
    const zip = createZip([
      { name: '01 Solicitud de formalización.pdf', data: Buffer.from('%PDF-1.7 uno') },
      { name: '02 Declaración jurada.pdf', data: Buffer.from('%PDF-1.7 dos') },
    ]);
    const dir = await mkdtemp(join(tmpdir(), 'docunex-zip-'));
    try {
      await writeFile(join(dir, 'test.zip'), zip);
      // `unzip -t` comprueba la estructura y los CRC.
      expect(execFileSync('unzip', ['-t', join(dir, 'test.zip')]).toString()).toContain(
        'No errors detected',
      );
      execFileSync('unzip', ['-q', join(dir, 'test.zip'), '-d', join(dir, 'out')]);
      expect(
        (await readFile(join(dir, 'out', '01 Solicitud de formalización.pdf'))).toString(),
      ).toBe('%PDF-1.7 uno');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
