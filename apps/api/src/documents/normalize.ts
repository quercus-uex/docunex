import type { AcceptedMimeType, DocumentAuthenticity } from '@docunex/shared';
import * as mupdf from 'mupdf';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';

/** Error esperable al procesar un documento; su mensaje se muestra al usuario. */
export class DocumentProcessingError extends Error {
  override name = 'DocumentProcessingError';
}

export interface DetectedType {
  mime: AcceptedMimeType;
  extension: string;
}

export interface NormalizedPdf {
  pdf: Uint8Array;
  pageCount: number;
}

const IMAGE_FORMATS: Partial<Record<string, DetectedType>> = {
  jpeg: { mime: 'image/jpeg', extension: 'jpg' },
  png: { mime: 'image/png', extension: 'png' },
  tiff: { mime: 'image/tiff', extension: 'tiff' },
  webp: { mime: 'image/webp', extension: 'webp' },
};

/** Tipo real del fichero según su contenido (no según su nombre), o `null` si no se acepta. */
export async function detectFileType(data: Uint8Array): Promise<DetectedType | null> {
  // La cabecera %PDF- puede ir precedida de basura; los lectores la buscan en el primer KB.
  if (Buffer.from(data.subarray(0, 1024)).includes('%PDF-')) {
    return { mime: 'application/pdf', extension: 'pdf' };
  }
  try {
    const { format } = await sharp(data).metadata();
    return IMAGE_FORMATS[format] ?? null;
  } catch {
    return null;
  }
}

// A4 en puntos PDF y margen de 10 mm alrededor de la imagen.
const A4_SHORT = 595.28;
const A4_LONG = 841.89;
const MARGIN = 28.35;
// Lado mayor máximo: ~200 ppp sobre el lado largo de un A4 (11,69 pulgadas).
const MAX_IMAGE_SIDE = 2339;

/**
 * Convierte una imagen (o cada página de un TIFF multipágina) en páginas A4 con la imagen centrada.
 * Aplica la orientación EXIF, reduce la resolución y recodifica: PNG si es un escaneo de 1 bit
 * (blanco y negro puro) y JPEG en el resto de casos.
 */
export async function imageToPdf(data: Uint8Array): Promise<NormalizedPdf> {
  const metadata = await sharp(data)
    .metadata()
    .catch(() => {
      throw new DocumentProcessingError('La imagen está dañada o no se puede leer.');
    });
  const pages = metadata.pages ?? 1;
  const bilevel = metadata.bitsPerSample === 1;

  const pdf = await PDFDocument.create();
  for (let page = 0; page < pages; page++) {
    const pipeline = sharp(data, { page })
      .rotate()
      .resize({
        width: MAX_IMAGE_SIDE,
        height: MAX_IMAGE_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' });

    const { data: encoded, info } = bilevel
      ? await pipeline.png({ palette: true, colours: 2 }).toBuffer({ resolveWithObject: true })
      : await pipeline.jpeg({ quality: 80, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    const image = bilevel ? await pdf.embedPng(encoded) : await pdf.embedJpg(encoded);

    const landscape = info.width > info.height;
    const [pageWidth, pageHeight] = landscape ? [A4_LONG, A4_SHORT] : [A4_SHORT, A4_LONG];
    const scale = Math.min(
      (pageWidth - 2 * MARGIN) / info.width,
      (pageHeight - 2 * MARGIN) / info.height,
    );
    const width = info.width * scale;
    const height = info.height * scale;
    pdf.addPage([pageWidth, pageHeight]).drawImage(image, {
      x: (pageWidth - width) / 2,
      y: (pageHeight - height) / 2,
      width,
      height,
    });
  }

  return { pdf: await pdf.save(), pageCount: pages };
}

/**
 * Sanea un PDF con MuPDF: repara la estructura si está dañada, quita el cifrado cuando solo tiene
 * contraseña de propietario, elimina objetos sin usar y comprime. Después comprueba que pdf-lib
 * (que se usa al ensamblar el expediente) puede abrirlo.
 */
export async function normalizePdf(data: Uint8Array): Promise<NormalizedPdf> {
  let document: mupdf.Document;
  try {
    document = mupdf.Document.openDocument(data, 'application/pdf');
  } catch {
    throw new DocumentProcessingError('El PDF está dañado y no se ha podido reparar.');
  }

  let result: NormalizedPdf;
  try {
    if (document.needsPassword()) {
      throw new DocumentProcessingError(
        'El PDF está protegido con contraseña de apertura. Quítala (por ejemplo, imprimiéndolo a PDF) y vuelve a subirlo.',
      );
    }
    const pageCount = document.countPages();
    if (pageCount === 0) throw new DocumentProcessingError('El PDF no tiene páginas.');

    const pdf = document.asPDF();
    if (!pdf) throw new DocumentProcessingError('El fichero no es un PDF válido.');
    const buffer = pdf.saveToBuffer('encrypt=none,garbage=deduplicate,compress');
    // Copia fuera de la memoria de WebAssembly antes de liberar el buffer.
    result = { pdf: Uint8Array.from(buffer.asUint8Array()), pageCount };
    buffer.destroy();
  } catch (error) {
    if (error instanceof DocumentProcessingError) throw error;
    throw new DocumentProcessingError('No se ha podido procesar el PDF.');
  } finally {
    document.destroy();
  }

  let loadedPages: number;
  try {
    loadedPages = (await PDFDocument.load(result.pdf)).getPageCount();
  } catch {
    throw new DocumentProcessingError('El PDF tiene una estructura que no se puede combinar.');
  }
  if (loadedPages !== result.pageCount) {
    throw new DocumentProcessingError('El PDF tiene una estructura que no se puede combinar.');
  }
  return result;
}

/** Un fichero de los que se unen en un documento. */
export interface CombinedPart {
  data: Uint8Array;
  mime: AcceptedMimeType;
  filename: string;
}

/**
 * Une varios ficheros (imágenes y PDF), en su orden, en un único PDF: las dos caras del DNI, las
 * páginas del libro de familia fotografiadas una a una… Cada uno se normaliza como si se subiera
 * solo; si alguno no se puede procesar (un PDF con contraseña de apertura, una imagen dañada), el
 * error dice cuál es.
 */
export async function combineIntoPdf(parts: readonly CombinedPart[]): Promise<NormalizedPdf> {
  const combined = await PDFDocument.create();
  for (const part of parts) {
    let normalized: NormalizedPdf;
    try {
      normalized =
        part.mime === 'application/pdf'
          ? await normalizePdf(part.data)
          : await imageToPdf(part.data);
    } catch (error) {
      if (error instanceof DocumentProcessingError) {
        throw new DocumentProcessingError(`«${part.filename}»: ${error.message}`);
      }
      throw error;
    }
    const source = await PDFDocument.load(normalized.pdf);
    for (const page of await combined.copyPages(source, source.getPageIndices())) {
      combined.addPage(page);
    }
  }
  return { pdf: await combined.save(), pageCount: combined.getPageCount() };
}

/**
 * Si un PDF lleva firma electrónica incrustada (PAdES o PKCS#7), como los documentos electrónicos
 * originales y las copias auténticas que expiden las administraciones. Busca un diccionario de firma
 * con su `/ByteRange` en el fichero tal como se subió: los diccionarios de firma no pueden ir en
 * flujos de objetos comprimidos, así que basta con leer el texto.
 */
export function hasDigitalSignature(data: Uint8Array): boolean {
  const text = Buffer.from(data).toString('latin1');
  return (
    /\/ByteRange\s*\[/.test(text) &&
    /\/Type\s*\/Sig\b|\/SubFilter\s*\/(?:adbe\.pkcs7|ETSI\.CAdES)/.test(text)
  );
}

/**
 * Textos con los que las administraciones identifican un código para verificar el documento en su
 * sede electrónica: el CSV (código seguro de verificación) y el CEA de la Seguridad Social.
 */
const VERIFICATION_CODE =
  /c[óo]digo seguro de verificaci[óo]n|\bCSV\b|c[óo]digo electr[óo]nico de autenticidad|verificaci[óo]n de integridad de documentos/i;

/**
 * Cómo se puede verificar un PDF como documento electrónico original o copia auténtica: por su
 * firma incrustada o por un código de verificación impreso en sus páginas (`pageTexts`).
 */
export function documentAuthenticity(
  original: Uint8Array,
  pageTexts: readonly string[],
): DocumentAuthenticity {
  if (hasDigitalSignature(original)) return 'signature';
  return pageTexts.some((text) => VERIFICATION_CODE.test(text)) ? 'code' : 'none';
}
