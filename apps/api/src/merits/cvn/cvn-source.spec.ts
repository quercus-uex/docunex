import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { cvn, makeCvnPdf, zipFiles, zipSingle } from '../../../test/support/cvn.js';
import { makePdf } from '../../../test/support/fixtures.js';
import { createZip } from '../../common/zip.js';
import {
  CVN_TOO_LARGE,
  extractCvnXml,
  MAX_INFLATED_BYTES,
  MAX_ZIP_ENTRIES,
  NO_EMBEDDED_CVN,
  NOT_A_CVN,
  ZIP_TOO_MANY_FILES,
} from './cvn-source.js';

const xml = cvn.document(
  { given: 'Lucía' },
  cvn.item('060.010.010.000', cvn.title('060.010.010.030', 'Título ñ')),
);

describe('extractCvnXml', () => {
  it('lee el CVN-XML del PDF de la FECYT (ZIP en base64 en /Info /CVN-XML)', async () => {
    expect(await extractCvnXml(await makeCvnPdf(xml))).toBe(xml);
  });

  it('lo encuentra también como fichero adjunto del PDF', async () => {
    expect(await extractCvnXml(await makeCvnPdf(xml, { attach: true }))).toBe(xml);
  });

  it('acepta el XML suelto (UTF-8 o ISO-8859-1) o comprimido en ZIP', async () => {
    expect(await extractCvnXml(Buffer.from(`﻿${xml}`, 'utf8'))).toBe(xml);
    const latin = xml.replace('encoding="UTF-8"', 'encoding="ISO-8859-1"');
    expect(await extractCvnXml(Buffer.from(latin, 'latin1'))).toBe(latin);
    expect(await extractCvnXml(zipSingle('cv.xml', Buffer.from(xml)))).toBe(xml);
    const stored = createZip([
      { name: 'LEEME.txt', data: Buffer.from('hola') },
      { name: 'CV.XML', data: Buffer.from(xml) },
    ]);
    expect(await extractCvnXml(stored)).toBe(xml);
  });

  it('explica qué hacer si el PDF no lleva los datos del CVN', async () => {
    const pdf = await makeCvnPdf(null);
    await expect(extractCvnXml(pdf)).rejects.toThrow(NO_EMBEDDED_CVN);
    const plain = await makePdf(1);
    await expect(extractCvnXml(plain)).rejects.toThrow(NO_EMBEDDED_CVN);
  });

  it('rechaza ficheros que no son un CVN', async () => {
    await expect(extractCvnXml(new Uint8Array(0))).rejects.toThrow(/no es un CVN/);
    await expect(extractCvnXml(Buffer.from('<?xml version="1.0"?><otra/>'))).rejects.toThrow(
      /no es un CVN/,
    );
  });

  describe('ZIP maliciosos', () => {
    it('no abre ZIP dentro de ZIP ni ficheros que no son .xml', async () => {
      const inner = zipSingle('cv.xml', Buffer.from(xml));
      await expect(extractCvnXml(zipSingle('cv.zip', inner))).rejects.toThrow(NOT_A_CVN);
      // Un ZIP con nombre .xml tampoco se abre: solo hay un nivel.
      await expect(extractCvnXml(zipSingle('cv.xml', inner))).rejects.toThrow(NOT_A_CVN);
      await expect(extractCvnXml(zipSingle('cv.txt', Buffer.from(xml)))).rejects.toThrow(NOT_A_CVN);
      // El ZIP del PDF tampoco puede llevar otro ZIP dentro.
      const pdf = await makeCvnPdf(null, { zip: zipSingle('cv.xml', inner) });
      await expect(extractCvnXml(pdf)).rejects.toThrow(NO_EMBEDDED_CVN);
    });

    it('rechaza ZIP con demasiados ficheros', async () => {
      const files = Array.from({ length: MAX_ZIP_ENTRIES + 1 }, (_, index) => ({
        name: `${index}.xml`,
        data: Buffer.from('<x/>'),
      }));
      await expect(extractCvnXml(createZip(files))).rejects.toThrow(ZIP_TOO_MANY_FILES);
    });

    it('deja de descomprimir al pasar del límite, en uno o en varios ficheros', async () => {
      const bomb = Buffer.alloc(MAX_INFLATED_BYTES + 1, 0x20);
      const started = Date.now();
      await expect(extractCvnXml(zipSingle('cv.xml', bomb))).rejects.toThrow(CVN_TOO_LARGE);
      const half = Buffer.alloc(MAX_INFLATED_BYTES / 2 + 1, 0x20);
      const several = zipFiles([
        ['a.xml', half],
        ['b.xml', half],
        ['cv.xml', Buffer.from(xml)],
      ]);
      await expect(extractCvnXml(several)).rejects.toThrow(CVN_TOO_LARGE);
      const pdf = await makeCvnPdf(null, { zip: zipSingle('cv.xml', bomb) });
      await expect(extractCvnXml(pdf)).rejects.toThrow(CVN_TOO_LARGE);
      expect(Date.now() - started).toBeLessThan(5000);
    });

    it('limita también lo que descomprime un fichero adjunto al PDF', async () => {
      const pdf = await PDFDocument.create();
      pdf.addPage();
      await pdf.attach(Buffer.alloc(MAX_INFLATED_BYTES + 1, 0x20), 'cv.xml', {
        mimeType: 'application/xml',
      });
      await expect(extractCvnXml(Buffer.from(await pdf.save()))).rejects.toThrow(CVN_TOO_LARGE);
    });
  });
});
