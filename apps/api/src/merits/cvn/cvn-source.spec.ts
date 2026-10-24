import { describe, expect, it } from 'vitest';
import { cvn, makeCvnPdf, zipSingle } from '../../../test/support/cvn.js';
import { makePdf } from '../../../test/support/fixtures.js';
import { extractCvnXml, NO_EMBEDDED_CVN } from './cvn-source.js';

const xml = cvn.document(
  { given: 'Lucía' },
  cvn.item('060.010.010.000', cvn.title('060.010.010.030', 'Título ñ')),
);

describe('extractCvnXml', () => {
  it('lee el CVN-XML del PDF de la FECYT (ZIP en base64 en /Info /CVN-XML)', async () => {
    expect(extractCvnXml(await makeCvnPdf(xml))).toBe(xml);
  });

  it('lo encuentra también como fichero adjunto del PDF', async () => {
    expect(extractCvnXml(await makeCvnPdf(xml, { attach: true }))).toBe(xml);
  });

  it('acepta el XML suelto (UTF-8 o ISO-8859-1) o comprimido en ZIP', () => {
    expect(extractCvnXml(Buffer.from(`﻿${xml}`, 'utf8'))).toBe(xml);
    const latin = xml.replace('encoding="UTF-8"', 'encoding="ISO-8859-1"');
    expect(extractCvnXml(Buffer.from(latin, 'latin1'))).toBe(latin);
    expect(extractCvnXml(zipSingle('cv.xml', Buffer.from(xml)))).toBe(xml);
  });

  it('explica qué hacer si el PDF no lleva los datos del CVN', async () => {
    const pdf = await makeCvnPdf(null);
    expect(() => extractCvnXml(pdf)).toThrow(NO_EMBEDDED_CVN);
    const plain = await makePdf(1);
    expect(() => extractCvnXml(plain)).toThrow(NO_EMBEDDED_CVN);
  });

  it('rechaza ficheros que no son un CVN', () => {
    expect(() => extractCvnXml(new Uint8Array(0))).toThrow(/no es un CVN/);
    expect(() => extractCvnXml(Buffer.from('<?xml version="1.0"?><otra/>'))).toThrow(
      /no es un CVN/,
    );
  });
});
