import * as mupdf from 'mupdf';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createWorker, OEM, type Worker } from 'tesseract.js';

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

export interface OcrPoolOptions {
  /** Workers de Tesseract como máximo (cada uno ocupa del orden de 100 MB). */
  workers: number;
  /** Tras este tiempo sin uso se cierran todos, para liberar la memoria. */
  idleMs: number;
}

/**
 * Workers de Tesseract reutilizados entre documentos: crear uno (cargar el WebAssembly y los datos
 * del idioma) cuesta más que leer una página. Se limita su número para acotar la memoria y se
 * cierran si no se usan.
 */
class OcrPool {
  private options: OcrPoolOptions = { workers: 1, idleMs: 60_000 };
  private readonly idle: Worker[] = [];
  /** Workers vivos o creándose, en uso o no. */
  private size = 0;
  private readonly waiting: { resolve: (worker: Worker) => void; reject: (e: unknown) => void }[] =
    [];
  private idleTimer?: NodeJS.Timeout;

  configure(options: Partial<OcrPoolOptions>): void {
    this.options = { ...this.options, ...options };
  }

  async acquire(): Promise<Worker> {
    clearTimeout(this.idleTimer);
    const worker = this.idle.pop();
    if (worker) return worker;
    if (this.size >= this.options.workers) {
      return new Promise((resolve, reject) => this.waiting.push({ resolve, reject }));
    }
    this.size++;
    try {
      // `cacheMethod: 'none'`: no copia los datos del idioma en el directorio de trabajo.
      return await createWorker('spa', OEM.LSTM_ONLY, {
        langPath: SPANISH_DATA,
        gzip: true,
        cacheMethod: 'none',
      });
    } catch (error) {
      this.size--;
      throw error;
    }
  }

  release(worker: Worker): void {
    const next = this.waiting.shift();
    if (next) return next.resolve(worker);
    this.idle.push(worker);
    if (this.idle.length === this.size) {
      this.idleTimer = setTimeout(() => void this.closeIdle(), this.options.idleMs);
      this.idleTimer.unref();
    }
  }

  /** Cierra un worker que ha fallado o se ha quedado colgado. */
  async discard(worker: Worker): Promise<void> {
    this.size--;
    const next = this.waiting.shift();
    if (next) this.acquire().then(next.resolve, next.reject);
    await worker.terminate().catch(() => undefined);
  }

  async closeIdle(): Promise<void> {
    clearTimeout(this.idleTimer);
    const workers = this.idle.splice(0);
    this.size -= workers.length;
    await Promise.all(workers.map((worker) => worker.terminate().catch(() => undefined)));
  }
}

const pool = new OcrPool();

/** Ajusta el número de workers de OCR de este proceso. */
export function configureOcr(options: Partial<OcrPoolOptions>): void {
  pool.configure(options);
}

/** Cierra los workers de OCR sin uso (al apagar el proceso). */
export function closeOcr(): Promise<void> {
  return pool.closeIdle();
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

  const worker = await pool.acquire();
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
    const texts = await Promise.race([recognize, timeout]);
    pool.release(worker);
    return texts;
  } catch (error) {
    // Puede seguir ocupado con la página que no terminó: se descarta.
    await pool.discard(worker);
    throw error;
  } finally {
    clearTimeout(timer);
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
