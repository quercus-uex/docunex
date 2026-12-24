import fontkit from '@pdf-lib/fontkit';
import { PDFArray, PDFDict, PDFDocument, type PDFFont, PDFName, type PDFPage, rgb } from 'pdf-lib';

/**
 * Relleno de impresos oficiales escribiendo encima de sus páginas. No se usan los campos del
 * formulario (algunos faltan o están mal hechos): se dibuja el texto en su sitio y se quitan los
 * campos, para que los vacíos no se vean ni se puedan editar.
 *
 * Coordenadas en puntos PDF, con el origen abajo a la izquierda (las de pdf-lib).
 */

/** Texto que empieza en `x` con la línea base en `y`. */
export interface OverlayText {
  /** Página, desde 0. */
  page: number;
  x: number;
  y: number;
  text: string;
  /** Ancho disponible: el texto se reduce hasta caber (y, si no cabe a 6 pt, se recorta con "…"). */
  width?: number;
  size?: number;
  /** Con `center`/`right`, `x` es el borde izquierdo del hueco de ancho `width`. */
  align?: 'left' | 'center' | 'right';
}

/** Casilla marcada con una X centrada en (`x`, `y`). */
export interface OverlayMark {
  page: number;
  x: number;
  y: number;
  mark: true;
  size?: number;
}

export type OverlayEntry = OverlayText | OverlayMark;

/** Tabla de una hoja anexa (filas que no caben en el impreso). */
export interface OverlayAnnexTable {
  title: string;
  columns: { label: string; width: number }[];
  rows: string[][];
}

/** Hoja anexa que se añade al final, en A4. */
export interface OverlayAnnex {
  title: string;
  /** Línea bajo el título, p. ej. el nombre del interesado. */
  subtitle?: string | null;
  tables: OverlayAnnexTable[];
}

export interface FillOptions {
  /** Metadatos del PDF. */
  title?: string;
  author?: string | null;
  subject?: string;
  /** Tamaño por defecto del texto (9 pt). */
  size?: number;
  /** Hoja anexa, si hay filas que no caben en el impreso. */
  annex?: OverlayAnnex | null;
}

export const MIN_FONT_SIZE = 6;
const DEFAULT_SIZE = 9;
const INK = rgb(0, 0, 0);

/**
 * Ajusta un texto a un ancho: lo reduce de 0,25 en 0,25 pt hasta `MIN_FONT_SIZE` y, si aun así no cabe,
 * lo recorta con "…".
 */
export function fitText(
  font: PDFFont,
  text: string,
  size: number,
  width: number | undefined,
): { text: string; size: number } {
  if (width === undefined || font.widthOfTextAtSize(text, size) <= width) return { text, size };
  let fitted = size;
  while (fitted > MIN_FONT_SIZE && font.widthOfTextAtSize(text, fitted) > width) fitted -= 0.25;
  fitted = Math.max(fitted, MIN_FONT_SIZE);
  if (font.widthOfTextAtSize(text, fitted) <= width) return { text, size: fitted };
  let cut = text.length;
  while (cut > 0 && font.widthOfTextAtSize(`${text.slice(0, cut).trimEnd()}…`, fitted) > width) {
    cut--;
  }
  return { text: `${text.slice(0, cut).trimEnd()}…`, size: fitted };
}

/** Quita el formulario (AcroForm) y los widgets de sus campos; conserva el resto de anotaciones. */
function removeForm(doc: PDFDocument) {
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;
    const kept = annots
      .asArray()
      .filter(
        (ref) =>
          doc.context.lookupMaybe(ref, PDFDict)?.get(PDFName.of('Subtype')) !==
          PDFName.of('Widget'),
      );
    if (kept.length === 0) page.node.delete(PDFName.of('Annots'));
    else page.node.set(PDFName.of('Annots'), doc.context.obj(kept));
  }
  doc.catalog.delete(PDFName.of('AcroForm'));
}

function drawEntry(page: PDFPage, font: PDFFont, entry: OverlayEntry, defaultSize: number) {
  if ('mark' in entry) {
    const size = entry.size ?? 9;
    const width = font.widthOfTextAtSize('X', size);
    // Altura de las mayúsculas de Liberation Sans: 0,716 em.
    page.drawText('X', {
      x: entry.x - width / 2,
      y: entry.y - (0.716 * size) / 2,
      size,
      font,
      color: INK,
    });
    return;
  }
  const text = entry.text.replace(/\s+/g, ' ').trim();
  if (!text) return;
  const fitted = fitText(font, text, entry.size ?? defaultSize, entry.width);
  const textWidth = font.widthOfTextAtSize(fitted.text, fitted.size);
  const offset =
    entry.width === undefined || entry.align === undefined || entry.align === 'left'
      ? 0
      : (entry.width - textWidth) / (entry.align === 'center' ? 2 : 1);
  page.drawText(fitted.text, {
    x: entry.x + offset,
    y: entry.y,
    size: fitted.size,
    font,
    color: INK,
  });
}

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;

/** Añade la hoja anexa (y las que hagan falta si no cabe en una). */
function drawAnnex(doc: PDFDocument, font: PDFFont, annex: OverlayAnnex) {
  let page = doc.addPage(A4);
  let y = A4[1] - MARGIN;
  const write = (text: string, x: number, size: number, width?: number) => {
    const fitted = fitText(font, text, size, width);
    page.drawText(fitted.text, { x, y, size: fitted.size, font, color: INK });
  };
  const newPageIfNeeded = (height: number) => {
    if (y - height >= MARGIN) return;
    page = doc.addPage(A4);
    y = A4[1] - MARGIN;
  };

  write(annex.title, MARGIN, 13, A4[0] - 2 * MARGIN);
  y -= 18;
  if (annex.subtitle) {
    write(annex.subtitle, MARGIN, 10, A4[0] - 2 * MARGIN);
    y -= 14;
  }
  for (const table of annex.tables) {
    y -= 14;
    newPageIfNeeded(50);
    write(table.title, MARGIN, 10.5, A4[0] - 2 * MARGIN);
    y -= 18;
    let x = MARGIN;
    for (const column of table.columns) {
      write(column.label, x, 8.5, column.width - 4);
      x += column.width;
    }
    page.drawLine({
      start: { x: MARGIN, y: y - 4 },
      end: { x: x, y: y - 4 },
      thickness: 0.5,
      color: rgb(0, 0, 0),
    });
    y -= 17;
    for (const row of table.rows) {
      newPageIfNeeded(16);
      x = MARGIN;
      for (const [index, column] of table.columns.entries()) {
        write(row[index] ?? '', x, 9.5, column.width - 4);
        x += column.width;
      }
      y -= 16;
    }
  }
}

/**
 * Rellena un impreso oficial: escribe cada entrada en su página, quita los campos del formulario,
 * añade la hoja anexa si la hay y fija los metadatos. `font` es una TrueType (Liberation Sans): se
 * incrusta solo con los caracteres usados, así que admite cualquier nombre.
 */
export async function fillOfficialPdf(
  template: Uint8Array,
  font: Uint8Array,
  entries: readonly OverlayEntry[],
  options: FillOptions = {},
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(template);
  doc.registerFontkit(fontkit);
  const embedded = await doc.embedFont(font, { subset: true });
  removeForm(doc);

  const pages = doc.getPages();
  for (const entry of entries) {
    const page = pages[entry.page];
    if (!page) throw new Error(`El impreso no tiene la página ${entry.page + 1}`);
    drawEntry(page, embedded, entry, options.size ?? DEFAULT_SIZE);
  }
  if (options.annex && options.annex.tables.some((table) => table.rows.length > 0)) {
    drawAnnex(doc, embedded, options.annex);
  }

  if (options.title) doc.setTitle(options.title);
  if (options.author) doc.setAuthor(options.author);
  if (options.subject) doc.setSubject(options.subject);
  doc.setCreator('DocUNEx');
  doc.setProducer('DocUNEx');
  doc.setLanguage('es-ES');
  return doc.save();
}
