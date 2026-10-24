import * as mupdf from 'mupdf';
import { inflateRawSync } from 'node:zlib';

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
export function extractCvnXml(data: Uint8Array): string {
  if (isPdf(data)) return xmlFromPdf(data);
  const xml = xmlFromBytes(data);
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

/** XML del CVN en estos bytes: XML tal cual o un ZIP con el XML. */
function xmlFromBytes(data: Uint8Array): string | null {
  if (isZip(data)) {
    for (const entry of unzip(data)) {
      const xml = xmlFromBytes(entry);
      if (xml) return xml;
    }
    return null;
  }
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

function xmlFromPdf(data: Uint8Array): string {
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
    for (const contents of cvnPayloads(pdf)) {
      const xml = xmlFromBytes(contents);
      if (xml) return xml;
    }
    throw new CvnImportError(NO_EMBEDDED_CVN);
  } finally {
    document.destroy();
  }
}

/** Contenidos del PDF que pueden ser el CVN-XML, del más al menos probable. */
function* cvnPayloads(pdf: mupdf.PDFDocument): Generator<Uint8Array> {
  const info = pdf.getTrailer().get('Info');
  const value = info.isDictionary() ? info.get('CVN-XML') : null;
  if (value?.isString()) {
    const text = Buffer.from(value.asByteString()).toString('latin1');
    yield text.trimStart().startsWith('<')
      ? value.asByteString()
      : Buffer.from(text.replace(/\s+/g, ''), 'base64');
  }
  for (const filespec of Object.values(pdf.getEmbeddedFiles())) {
    const contents = pdf.getEmbeddedFileContents(filespec);
    if (contents) yield contents.asUint8Array();
  }
  for (let index = 0; index < pdf.countPages(); index++) {
    const page = pdf.loadPage(index);
    try {
      for (const annotation of page.getAnnotations()) {
        if (annotation.getType() !== 'FileAttachment' || !annotation.hasFilespec()) continue;
        const contents = pdf.getEmbeddedFileContents(annotation.getFileSpec());
        if (contents) yield contents.asUint8Array();
      }
    } finally {
      page.destroy();
    }
  }
}

// --- ZIP --------------------------------------------------------------------------------------

function isZip(data: Uint8Array): boolean {
  return data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

/** Máximo que se descomprime de un fichero del ZIP. */
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;

/**
 * Ficheros de un ZIP (sin cifrar, guardados o comprimidos con deflate). Los tamaños se leen del
 * directorio central, porque el editor de la FECYT los deja a cero en la cabecera local.
 */
function* unzip(data: Uint8Array): Generator<Uint8Array> {
  const view = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const end = view.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > view.length) return;
  const entries = view.readUInt16LE(end + 10);
  let offset = view.readUInt32LE(end + 16);
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > view.length || view.readUInt32LE(offset) !== 0x02014b50) return;
    const method = view.readUInt16LE(offset + 10);
    const compressedSize = view.readUInt32LE(offset + 20);
    const nameLength = view.readUInt16LE(offset + 28);
    const extraLength = view.readUInt16LE(offset + 30);
    const commentLength = view.readUInt16LE(offset + 32);
    const local = view.readUInt32LE(offset + 42);
    offset += 46 + nameLength + extraLength + commentLength;
    if (local + 30 > view.length || view.readUInt32LE(local) !== 0x04034b50) continue;
    const start = local + 30 + view.readUInt16LE(local + 26) + view.readUInt16LE(local + 28);
    const raw = view.subarray(start, start + compressedSize);
    try {
      if (method === 0) yield raw;
      else if (method === 8) yield inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES });
    } catch {
      // Un fichero dañado se salta; si no queda ninguno, el CVN no se encuentra.
    }
  }
}
