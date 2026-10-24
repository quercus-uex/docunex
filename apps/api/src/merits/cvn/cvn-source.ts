import * as mupdf from 'mupdf';
import { inflate, inflateRaw } from 'node:zlib';

/** Error con un mensaje para el usuario: el fichero no sirve para importar el CVN. */
export class CvnImportError extends Error {}

export const NO_EMBEDDED_CVN =
  'Este PDF no incluye los datos del CVN. Descárgalo de nuevo desde el editor de la FECYT ' +
  '(cvn.fecyt.es, «Generar CVN» en PDF) y súbelo sin imprimirlo ni escanearlo.';

export const NOT_A_CVN =
  'El fichero no es un CVN. Sube el PDF que genera el editor de la FECYT o el XML del CVN.';

/**
 * XML del CVN (`cv.xml`) a partir del fichero subido: el propio XML (o un ZIP que lo contiene), o
 * el que lleva dentro el PDF que genera el editor de la FECYT.
 *
 * El PDF de la FECYT guarda el CVN-XML en la entrada `/CVN-XML` del diccionario `/Info`: un ZIP en
 * base64 con un único fichero `cv.xml` (verificado con PDF reales de las versiones 1.3.0 y 1.4.0;
 * lo describen también el portal del investigador de la Universidad de La Laguna,
 * github.com/tic-ull/portal-del-investigador-cvn, y J. C. Angulo, TFM, Universidad de Granada,
 * 2018). Por si versiones posteriores lo adjuntan como fichero, se buscan también los ficheros
 * incrustados.
 */
export async function extractCvnXml(data: Uint8Array): Promise<string> {
  const budget: InflateBudget = { remaining: MAX_INFLATED_BYTES };
  if (isPdf(data)) return xmlFromPdf(data, budget);
  const xml = await xmlFromBytes(data, budget);
  if (!xml) throw new CvnImportError(NOT_A_CVN);
  return xml;
}

function isPdf(data: Uint8Array): boolean {
  return Buffer.from(data.subarray(0, 1024)).toString('latin1').includes('%PDF-');
}

/** Elemento raíz `<CVN>`, con o sin prefijo de espacio de nombres (`tns:`, `ns2:`…). */
function looksLikeCvn(text: string): boolean {
  return /<(?:[\w-]+:)?CVN[\s>]/.test(text);
}

/**
 * XML del CVN en estos bytes: XML tal cual o un ZIP con el XML. Solo se abre un nivel de ZIP (el
 * del PDF de la FECYT o el que sube el usuario) y, dentro, solo los ficheros `.xml`.
 */
async function xmlFromBytes(data: Uint8Array, budget: InflateBudget): Promise<string | null> {
  if (!isZip(data)) return xmlText(data);
  for (const entry of zipEntries(data)) {
    const contents = await inflateEntry(entry, budget);
    const xml = contents && xmlText(contents);
    if (xml) return xml;
  }
  return null;
}

function xmlText(data: Uint8Array): string | null {
  const text = decodeXml(data);
  return looksLikeCvn(text) ? text : null;
}

/** Texto del XML según la codificación que declara (UTF-8 si no declara ninguna). */
export function decodeXml(data: Uint8Array): string {
  const head = Buffer.from(data.subarray(0, 200)).toString('latin1');
  const declared = /<\?xml[^>]*encoding=["']([\w.-]+)["']/i.exec(head)?.[1]?.toLowerCase();
  const encoding =
    declared && ['iso-8859-1', 'latin1', 'windows-1252', 'iso-8859-15'].includes(declared)
      ? 'windows-1252'
      : 'utf-8';
  return new TextDecoder(encoding).decode(data).replace(/^﻿/, '');
}

async function xmlFromPdf(data: Uint8Array, budget: InflateBudget): Promise<string> {
  let document: mupdf.Document;
  try {
    document = mupdf.Document.openDocument(data, 'application/pdf');
  } catch {
    throw new CvnImportError('No se pudo abrir el PDF. Comprueba que no está dañado.');
  }
  try {
    if (document.needsPassword()) {
      throw new CvnImportError(
        'El PDF está protegido con contraseña. Sube una copia sin proteger.',
      );
    }
    const pdf = document.asPDF();
    if (!pdf) throw new CvnImportError(NOT_A_CVN);
    for (const contents of cvnPayloads(pdf, budget)) {
      const xml = await xmlFromBytes(await contents, budget);
      if (xml) return xml;
    }
    throw new CvnImportError(NO_EMBEDDED_CVN);
  } finally {
    document.destroy();
  }
}

/** Contenidos del PDF que pueden ser el CVN-XML, del más al menos probable. */
function* cvnPayloads(
  pdf: mupdf.PDFDocument,
  budget: InflateBudget,
): Generator<Uint8Array | Promise<Uint8Array>> {
  const info = pdf.getTrailer().get('Info');
  const value = info.isDictionary() ? info.get('CVN-XML') : null;
  if (value?.isString()) {
    const text = Buffer.from(value.asByteString()).toString('latin1');
    yield text.trimStart().startsWith('<')
      ? value.asByteString()
      : Buffer.from(text.replace(/\s+/g, ''), 'base64');
  }
  for (const filespec of Object.values(pdf.getEmbeddedFiles())) {
    yield embeddedFile(filespec, budget);
  }
  for (let index = 0; index < pdf.countPages(); index++) {
    const page = pdf.loadPage(index);
    try {
      for (const annotation of page.getAnnotations()) {
        if (annotation.getType() !== 'FileAttachment' || !annotation.hasFilespec()) continue;
        yield embeddedFile(annotation.getFileSpec(), budget);
      }
    } finally {
      page.destroy();
    }
  }
}

/**
 * Contenido de un fichero incrustado en el PDF. Se descomprime aquí, y no con MuPDF, para poner
 * límite a lo que ocupa: solo se aceptan ficheros sin comprimir o con `FlateDecode`.
 */
async function embeddedFile(filespec: mupdf.PDFObject, budget: InflateBudget): Promise<Uint8Array> {
  const stream = filespec.get('EF').get('F');
  if (!stream.isStream()) return new Uint8Array(0);
  const filter = stream.get('Filter');
  const flate = filter.isArray() && filter.length === 1 ? filter.get(0) : filter;
  const raw = stream.readRawStream().asUint8Array();
  if (flate.isNull()) return raw;
  if (!flate.isName() || flate.asName() !== 'FlateDecode' || !stream.get('DecodeParms').isNull()) {
    return new Uint8Array(0);
  }
  return (await inflateWithin(raw, budget, 'zlib')) ?? new Uint8Array(0);
}

// --- ZIP --------------------------------------------------------------------------------------

function isZip(data: Uint8Array): boolean {
  return data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

/** Ficheros como mucho en un ZIP: el del CVN lleva uno. */
export const MAX_ZIP_ENTRIES = 20;

/** Máximo que se descomprime en total al buscar el CVN (un CVN-XML real ocupa unos pocos MB). */
export const MAX_INFLATED_BYTES = 32 * 1024 * 1024;

export const ZIP_TOO_MANY_FILES =
  'El ZIP tiene demasiados ficheros. Sube el PDF del CVN, su XML o un ZIP que solo lleve el XML.';

export const CVN_TOO_LARGE =
  'El CVN ocupa demasiado al descomprimirlo. Sube el PDF que genera el editor de la FECYT o su XML.';

/** Lo que aún se puede descomprimir en esta importación. */
interface InflateBudget {
  remaining: number;
}

interface ZipEntry {
  method: number;
  raw: Uint8Array;
}

/**
 * Ficheros `.xml` de un ZIP (sin cifrar), aún comprimidos. Los tamaños se leen del directorio
 * central, porque el editor de la FECYT los deja a cero en la cabecera local.
 */
function* zipEntries(data: Uint8Array): Generator<ZipEntry> {
  const view = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const end = view.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > view.length) return;
  const entries = view.readUInt16LE(end + 10);
  if (entries > MAX_ZIP_ENTRIES) throw new CvnImportError(ZIP_TOO_MANY_FILES);
  let offset = view.readUInt32LE(end + 16);
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > view.length || view.readUInt32LE(offset) !== 0x02014b50) return;
    const method = view.readUInt16LE(offset + 10);
    const compressedSize = view.readUInt32LE(offset + 20);
    const nameLength = view.readUInt16LE(offset + 28);
    const extraLength = view.readUInt16LE(offset + 30);
    const commentLength = view.readUInt16LE(offset + 32);
    const local = view.readUInt32LE(offset + 42);
    const name = view.subarray(offset + 46, offset + 46 + nameLength).toString('latin1');
    offset += 46 + nameLength + extraLength + commentLength;
    if (!name.toLowerCase().endsWith('.xml')) continue;
    if (local + 30 > view.length || view.readUInt32LE(local) !== 0x04034b50) continue;
    const start = local + 30 + view.readUInt16LE(local + 26) + view.readUInt16LE(local + 28);
    yield { method, raw: view.subarray(start, start + compressedSize) };
  }
}

/** Contenido de un fichero del ZIP (guardado o comprimido con deflate), o null si no se puede leer. */
async function inflateEntry(entry: ZipEntry, budget: InflateBudget): Promise<Uint8Array | null> {
  if (entry.method === 0) {
    spend(budget, entry.raw.length);
    return entry.raw;
  }
  if (entry.method === 8) return inflateWithin(entry.raw, budget, 'raw');
  return null;
}

/**
 * Descomprime sin pasar de lo que queda del presupuesto: zlib se detiene al llegar al límite, y lo
 * hace fuera del hilo principal para no bloquear al resto de usuarios.
 */
async function inflateWithin(
  data: Uint8Array,
  budget: InflateBudget,
  format: 'raw' | 'zlib',
): Promise<Uint8Array | null> {
  if (budget.remaining <= 0) throw new CvnImportError(CVN_TOO_LARGE);
  try {
    const result = await new Promise<Buffer>((resolve, reject) =>
      (format === 'raw' ? inflateRaw : inflate)(
        data,
        { maxOutputLength: budget.remaining },
        (error, output) => (error ? reject(error) : resolve(output)),
      ),
    );
    spend(budget, result.length);
    return result;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') {
      throw new CvnImportError(CVN_TOO_LARGE);
    }
    // Un fichero dañado se salta; si no queda ninguno, el CVN no se encuentra.
    return null;
  }
}

function spend(budget: InflateBudget, bytes: number): void {
  budget.remaining -= bytes;
  if (budget.remaining < 0) throw new CvnImportError(CVN_TOO_LARGE);
}
