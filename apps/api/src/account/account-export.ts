import { extname } from 'node:path';

/**
 * Campos internos que no van en `datos.json`: claves del almacén, credenciales y la copia
 * congelada de cada expediente (sus datos ya están en el resto del fichero y en los PDF).
 */
const HIDDEN_KEYS = new Set([
  'userId',
  'user',
  'passwordHash',
  'sessionVersion',
  'oidcSubject',
  'originalKey',
  'pdfKey',
  'storageKey',
  'snapshot',
]);

/** JSON legible de la exportación, sin los campos internos. */
export function exportJson(data: unknown): string {
  return JSON.stringify(
    data,
    (key, value: unknown) => (HIDDEN_KEYS.has(key) ? undefined : value),
    2,
  );
}

/** Nombre válido en cualquier sistema de ficheros: sin barras ni caracteres reservados. */
export function safeFilename(name: string, maxLength = 120): string {
  const cleaned = name
    // oxlint-disable-next-line no-control-regex -- se quitan justamente los caracteres de control
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  return (cleaned || 'documento').slice(0, maxLength).trim();
}

/**
 * Nombre del original: el nombre legible del documento con la extensión del fichero guardado (la
 * del tipo detectado al subirlo) o, si no la tiene, la del fichero subido.
 */
export function documentFilename(document: {
  name: string;
  originalFilename: string;
  originalKey: string;
}): string {
  const extension = (
    extname(document.originalKey) || extname(document.originalFilename)
  ).toLowerCase();
  const base = safeFilename(document.name);
  return base.toLowerCase().endsWith(extension) ? base : `${base}${extension}`;
}

/** Evita nombres repetidos dentro del ZIP: «DNI.pdf», «DNI (2).pdf»… */
export class UniqueNames {
  private readonly used = new Set<string>();

  take(path: string): string {
    const extension = extname(path);
    const stem = path.slice(0, path.length - extension.length);
    let candidate = path;
    for (let n = 2; this.used.has(candidate.toLowerCase()); n++) {
      candidate = `${stem} (${n})${extension}`;
    }
    this.used.add(candidate.toLowerCase());
    return candidate;
  }
}
