import { describe, expect, it } from 'vitest';
import { makePdf, makeTextImage } from '../../test/support/fixtures.js';
import { imageToPdf } from './normalize.js';
import { ocrPageTexts } from './ocr.js';
import { extractPageTexts } from '../pdf/text.js';

describe('ocrPageTexts', () => {
  it('lee el texto de una imagen sin conexión', async () => {
    const { pdf } = await imageToPdf(
      await makeTextImage(['INFORME DE VIDA LABORAL', 'Tesorería General de la Seguridad Social']),
    );
    expect(extractPageTexts(pdf).join('')).toBe('');
    const [text] = await ocrPageTexts(pdf);
    expect(text).toMatch(/INFORME DE VIDA LABORAL/);
    expect(text).toMatch(/Tesorer.a General/);
  }, 30_000);

  it('lee solo las primeras páginas', async () => {
    expect(await ocrPageTexts(await makePdf(3), { pages: 2 })).toHaveLength(2);
  }, 30_000);

  it('falla si tarda demasiado', async () => {
    await expect(ocrPageTexts(await makePdf(1), { timeoutMs: 1 })).rejects.toThrow(/demasiado/);
  }, 30_000);
});
