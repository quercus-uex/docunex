import * as mupdf from 'mupdf';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createWorker, OEM } from 'tesseract.js';

const require = createRequire(import.meta.url);

/**
 * Datos del español incluidos en el paquete npm (modelo LSTM entero, el más ligero): el OCR funciona
 * sin conexión, sin descargar nada de un CDN.
 */
const SPANISH_DATA = path.join(
  path.dirname(require.resolve('@tesseract.js-data/spa/package.json')),
  '4.0.0_best_int',
);

/** Resolución a la que se renderizan las páginas para leerlas. */
const OCR_DPI = 200;

export interface OcrOptions {
  /** Páginas que se leen, desde la primera. */
  pages?: number;
  /** Tiempo máximo para todo el documento. */
  timeoutMs?: number;
}

/**
 * Lee con OCR el texto de las primeras páginas de un PDF sin texto (una foto o un escaneo). Solo
 * sirve para analizar el documento: el PDF guardado no cambia. Lanza un error si falla o tarda
 * demasiado; quien lo llame decide qué hacer (el documento no debe fallar por esto).
 */
export async function ocrPageTexts(
  pdf: Uint8Array,
  { pages = 2, timeoutMs = 30_000 }: OcrOptions = {},
): Promise<string[]> {
  const images = renderPages(pdf, pages);
  if (images.length === 0) return [];

  // `cacheMethod: 'none'`: no copia los datos del idioma en el directorio de trabajo.
  const worker = await createWorker('spa', OEM.LSTM_ONLY, {
    langPath: SPANISH_DATA,
    gzip: true,
    cacheMethod: 'none',
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    const recognize = (async () => {
      const texts: string[] = [];
      for (const image of images) {
        const { data } = await worker.recognize(image);
        texts.push(data.text.replace(/\s+/g, ' ').trim());
      }
      return texts;
    })();
    // Si se agota el tiempo, el fallo posterior del reconocimiento ya no importa.
    recognize.catch(() => undefined);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('El OCR ha tardado demasiado')), timeoutMs);
    });
    return await Promise.race([recognize, timeout]);
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

/** Las primeras páginas del PDF como PNG en escala de grises. */
function renderPages(pdf: Uint8Array, pages: number): Buffer[] {
  const document = mupdf.Document.openDocument(pdf, 'application/pdf');
  try {
    const count = Math.min(pages, document.countPages());
    return Array.from({ length: count }, (_, index) => {
      const page = document.loadPage(index);
      try {
        const pixmap = page.toPixmap(
          mupdf.Matrix.scale(OCR_DPI / 72, OCR_DPI / 72),
          mupdf.ColorSpace.DeviceGray,
          false,
          true,
        );
        try {
          return Buffer.from(pixmap.asPNG());
        } finally {
          pixmap.destroy();
        }
      } finally {
        page.destroy();
      }
    });
  } finally {
    document.destroy();
  }
}
