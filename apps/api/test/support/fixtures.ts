// Ficheros de prueba generados al vuelo (no se guardan en el repositorio).
import * as mupdf from 'mupdf';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';

export async function makePdf(pages: number, label = 'Documento'): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let page = 1; page <= pages; page++) {
    pdf.addPage().drawText(`${label} - pagina ${page}`, { x: 50, y: 750, size: 18, font });
  }
  return Buffer.from(await pdf.save());
}

/** PDF de una página con un texto largo, partido en líneas (Helvetica admite las tildes). */
export async function makeTextPdf(text: string): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage();
  const lines = text.match(/.{1,90}(?:\s|$)/g) ?? [];
  lines.forEach((line, index) => {
    page.drawText(line.trim(), { x: 40, y: 780 - index * 14, size: 10, font });
  });
  return Buffer.from(await pdf.save());
}

/** Foto (PNG) de una página con texto, como la de un documento escaneado. */
export async function makeTextImage(lines: string[]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage();
  lines.forEach((line, index) => {
    page.drawText(line, { x: 50, y: 760 - index * 20, size: 14, font });
  });
  const document = mupdf.Document.openDocument(await pdf.save(), 'application/pdf');
  try {
    const pixmap = document
      .loadPage(0)
      .toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceRGB, false, true);
    return Buffer.from(pixmap.asPNG());
  } finally {
    document.destroy();
  }
}

/**
 * PDF con un diccionario de firma electrónica (sin firma criptográfica real): basta para que se
 * reconozca como documento electrónico original.
 */
export async function makeSignedPdf(pages: number, label = 'Documento'): Promise<Buffer> {
  return Buffer.concat([
    await makePdf(pages, label),
    Buffer.from(
      '\n99 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /ByteRange [0 10 20 30] /Contents <00> >>\nendobj\n',
      'latin1',
    ),
  ]);
}

/** Re-guarda un PDF cifrado con MuPDF. Sin `userPassword` se abre sin contraseña. */
export function encryptPdf(
  data: Uint8Array,
  { ownerPassword, userPassword = '' }: { ownerPassword: string; userPassword?: string },
): Buffer {
  const document = mupdf.Document.openDocument(data, 'application/pdf');
  const buffer = document
    .asPDF()!
    .saveToBuffer(`encrypt=aes-256,owner-password=${ownerPassword},user-password=${userPassword}`);
  const result = Buffer.from(buffer.asUint8Array());
  buffer.destroy();
  document.destroy();
  return result;
}

export function makeJpeg(width: number, height: number, orientation?: number): Promise<Buffer> {
  const image = sharp({ create: { width, height, channels: 3, background: '#3366cc' } });
  return (orientation ? image.withMetadata({ orientation }) : image).jpeg().toBuffer();
}

export function makePng(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 4, background: '#ff000080' } })
    .png()
    .toBuffer();
}

/** Escaneo en blanco y negro puro (1 bit por píxel, TIFF CCITT G4). */
export function makeBilevelTiff(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
    .toColourspace('b-w')
    .tiff({ bitdepth: 1, compression: 'ccittfax4' })
    .toBuffer();
}

export interface EmbeddedImage {
  width: number;
  height: number;
  /** `DCTDecode` para JPEG, `FlateDecode` para PNG. */
  filter: string;
}

/** Imágenes incrustadas en un PDF, para comprobar cómo se han recodificado. */
export async function embeddedImages(data: Uint8Array): Promise<EmbeddedImage[]> {
  const document = await PDFDocument.load(data);
  return document.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    )
    .map((stream) => ({
      width: (stream.dict.get(PDFName.of('Width')) as PDFNumber).asNumber(),
      height: (stream.dict.get(PDFName.of('Height')) as PDFNumber).asNumber(),
      filter: String(stream.dict.get(PDFName.of('Filter'))).replace('/', ''),
    }));
}

/**
 * PDF que imita un escaneo a 300 ppp guardado sin pérdida: página A4 con renglones oscuros, algo de
 * ruido y la imagen en PNG (FlateDecode). Pesa varios MB por página.
 */
export async function makeScannedPdf(pages: number, label = 'Escaneo'): Promise<Buffer> {
  const width = 2480;
  const height = 3508;
  const lines = Array.from({ length: 60 }, (_, index) => {
    const y = 250 + index * 50;
    const length = 1200 + ((index * 379) % 800);
    return `<rect x="220" y="${y}" width="${length}" height="18" fill="#333"/>`;
  }).join('');
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${lines}</svg>`,
  );
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let page = 1; page <= pages; page++) {
    const png = await sharp({
      create: {
        width,
        height,
        channels: 3,
        background: '#ffffff',
        noise: { type: 'gaussian', mean: 236, sigma: 10 },
      },
    })
      .composite([{ input: svg }])
      .png({ compressionLevel: 6 })
      .toBuffer();
    const image = await pdf.embedPng(png);
    const pdfPage = pdf.addPage([595.28, 841.89]);
    pdfPage.drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
    pdfPage.drawText(`${label} - pagina ${page}`, { x: 50, y: 800, size: 14, font });
  }
  return Buffer.from(await pdf.save());
}
