import { readFile } from 'node:fs/promises';
import { FORMALIZATION_CHECKS } from '@docunex/shared';
import { PDFDocument, PDFName } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { FONT_FILES, OFFICIAL_FORM_FILES } from '../files.js';
import { EMPTY_CONTRACT_FORMS, EXAMPLE_CONTRACT_FORMS } from '../fixtures.js';
import { fillAdministrativeData } from '../official/administrative-data.js';
import { fillIrpf145 } from '../official/irpf-145.js';
import { fitText } from '../official/overlay.js';
import { pdfPages, renderPages } from '../test/pdf.js';
import { DegreeAuthorization } from './DegreeAuthorization.js';
import { FormalizationRequest } from './FormalizationRequest.js';
import { IncompatibilityDeclaration } from './IncompatibilityDeclaration.js';
import type { AdministrativeDataModel, Irpf145Model } from './models.js';

const forms = EXAMPLE_CONTRACT_FORMS;

/** Texto de una casilla en el PDF: la X (si está marcada) seguida del principio del texto. */
const checkText = (text: string) => text.slice(0, 40);

describe('FormalizationRequest', () => {
  it('ocupa una página con los datos, la plaza y las casillas marcadas', async () => {
    const pages = await renderPages(<FormalizationRequest model={forms.formalizationRequest} />);
    expect(pages).toHaveLength(1);
    const [text] = pages as [string];
    for (const expected of [
      'D/Dª Lucía Fernández Gómez',
      'C/ Ejemplo, 12, 3º B',
      '12345678Z',
      'lucia@example.com',
      'E X P O N E :',
      'plaza de categoría Personal Científico e Investigador (PCI),',
      'Área de Conocimiento Lenguajes y Sistemas Informáticos,',
      'en el Centro Escuela Politécnica,',
      'clave nº IN123456',
      'S O L I C I T A :',
      'Certificado de empadronamiento',
      'Cáceres, a 22 de octubre de 2026',
      'Firma:',
      'SECCIÓN DE GESTIÓN DE RECURSOS HUMANOS DE LA INVESTIGACIÓN',
    ]) {
      expect(text).toContain(expected);
    }
    const checked = new Set<string>(forms.formalizationRequest.checked);
    for (const check of FORMALIZATION_CHECKS) {
      const marked = text.includes(`X ${checkText(check.text)}`);
      expect(marked, check.id).toBe(checked.has(check.id));
    }
    expect(text).toContain('X Otros documentos (detallar):');
  });

  it('sin datos deja los huecos de puntos y el lugar "Badajoz/Cáceres"', async () => {
    const pages = await renderPages(
      <FormalizationRequest model={EMPTY_CONTRACT_FORMS.formalizationRequest} />,
    );
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatch(/Badajoz\/Cáceres, a …+ de …+ de …+ Firma:/);
    expect(pages[0]).toContain('Otros documentos (detallar): ……');
  });

  it('con muchos "otros documentos" sigue cabiendo en una página', async () => {
    const otherDocuments = Array.from(
      { length: 7 },
      (_, index) => `Documento adicional número ${index + 1} con un nombre bastante largo`,
    );
    const pages = await renderPages(
      <FormalizationRequest model={{ ...forms.formalizationRequest, otherDocuments }} />,
    );
    expect(pages).toHaveLength(1);
    for (const name of otherDocuments) expect(pages[0]).toContain(name);
  });
});

describe('DegreeAuthorization', () => {
  it('ocupa una página con los datos y el texto de la autorización', async () => {
    const pages = await renderPages(<DegreeAuthorization model={forms.degreeAuthorization} />);
    expect(pages).toHaveLength(1);
    for (const expected of [
      'D/Dª Lucía Fernández Gómez',
      'AUTORIZA:',
      'artículo 28.2 de la Ley 39/2015',
      'Cáceres, a 22 de octubre de 2026',
      'JEFA DEL SERVICIO DE RECURSOS HUMANOS DE LA INVESTIGACIÓN',
    ]) {
      expect(pages[0]).toContain(expected);
    }
  });

  it('imprime el pasaporte si no hay DNI', async () => {
    const model = {
      ...forms.degreeAuthorization,
      applicant: { ...forms.degreeAuthorization.applicant, dni: null, passport: 'XDA123456' },
    };
    const pages = await renderPages(<DegreeAuthorization model={model} />);
    expect(pages[0]).toContain('XDA123456');
  });
});

describe('IncompatibilityDeclaration', () => {
  it('ocupa una página con todos los datos y marca la otra actividad', async () => {
    const pages = await renderPages(
      <IncompatibilityDeclaration model={forms.incompatibilityDeclaration} />,
    );
    expect(pages).toHaveLength(1);
    const [text] = pages as [string];
    for (const expected of [
      'N.º 7.-',
      'D/Dª Lucía Fernández Gómez',
      'Personal Científico e Investigador (PCI)',
      'Escuela Politécnica',
      'DECLARA BAJO JURAMENTO/PROMESA LOS SIGUIENTES EXTREMOS:',
      'Nacido en Plasencia',
      'el día 14',
      'de marzo , de 1995',
      'expedido en Cáceres',
      'el día 20 de mayo de 2021',
      'En posesión del título de Grado en Ingeniería Informática',
      'expedido por la Universidad de Extremadura',
      'X Se encuentra desempeñando otra actividad pública o privada de Profesor asociado',
      'con fecha de 1 de septiembre de 2025',
      'Juro-prometo cumplir fielmente',
      '(Firma)',
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain('X En cumplimiento del artículo 13.1');
  });

  it('sin otra actividad marca la segunda opción', async () => {
    const pages = await renderPages(
      <IncompatibilityDeclaration
        model={{ ...forms.incompatibilityDeclaration, otherActivity: null }}
      />,
    );
    expect(pages[0]).toContain('X En cumplimiento del artículo 13.1');
    expect(pages[0]).not.toContain('X Se encuentra desempeñando');
  });

  it('nunca lleva fecha ni firma', async () => {
    for (const model of [
      forms.incompatibilityDeclaration,
      EMPTY_CONTRACT_FORMS.incompatibilityDeclaration,
    ]) {
      const pages = await renderPages(<IncompatibilityDeclaration model={model} />);
      expect(pages).toHaveLength(1);
      expect(pages[0]).toMatch(/Badajoz\/Cáceres, a …+ de …+ de 20…+ \(Firma\)/);
      expect(pages[0]).not.toContain('2026');
      expect(pages[0]).not.toContain('octubre');
    }
  });
});

let font: Uint8Array;
let administrativeTemplate: Uint8Array;
let irpfTemplate: Uint8Array;

beforeAll(async () => {
  [font, administrativeTemplate, irpfTemplate] = await Promise.all([
    readFile(FONT_FILES.sans),
    readFile(OFFICIAL_FORM_FILES.administrativeData),
    readFile(OFFICIAL_FORM_FILES.irpf145),
  ]);
});

/** El formulario se ha quitado: sin AcroForm ni widgets. */
async function expectNoForm(pdf: Uint8Array) {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  expect(doc.catalog.get(PDFName.of('AcroForm'))).toBeUndefined();
  for (const page of doc.getPages()) {
    const widgets = page.node
      .Annots()
      ?.asArray()
      .filter((ref) => doc.context.lookup(ref)?.toString().includes('/Widget'));
    expect(widgets ?? []).toHaveLength(0);
  }
  expect(doc.getTitle()).toBeTruthy();
  expect(doc.getProducer()).toBe('DocUNEx');
}

describe('fillAdministrativeData', () => {
  it('escribe los datos sobre el impreso nº 11 y quita el formulario', async () => {
    const pdf = await fillAdministrativeData(
      administrativeTemplate,
      font,
      forms.administrativeData,
    );
    const pages = pdfPages(pdf);
    expect(pages).toHaveLength(1);
    const [text] = pages as [string];
    for (const expected of [
      'Lucía Fernández Gómez',
      '12345678Z',
      'C/ Ejemplo, 12, 3º B',
      '927 000 000',
      '600 000 000',
      'lucia@example.com',
      'Personal Científico e Investigador (PCI)',
      'Ingeniería de Sistemas Informáticos y Telemáticos',
      'Martín Ruiz, Javier',
      'Cónyuge',
      '02/07/1993',
      'Martín Fernández, Irene',
      'Plasencia',
      '1995',
      'Casado/a',
      'Régimen General de la Seguridad Social',
      '10/12345678/37',
      'CaixaBank, S.A.',
      'Avda. de España, 1',
      '10002',
      'octubre',
      '2026',
    ]) {
      expect(text).toContain(expected);
    }
    // Una cifra del IBAN en cada casilla.
    expect(text.replace(/\s/g, '')).toContain('91210004184502000513');
    await expectNoForm(pdf);
  });

  it('pasa a una hoja anexa los familiares que no caben en la tabla', async () => {
    const model: AdministrativeDataModel = {
      ...forms.administrativeData,
      family: Array.from({ length: 6 }, (_, index) => ({
        name: `Martín Fernández, Hijo ${index + 1}`,
        relationship: 'Hijo/a',
        birthDate: `201${index}-01-01`,
        dependent: true,
      })),
      bank: { ...forms.administrativeData.bank, iban: 'DE89370400440532013000' },
    };
    const pages = pdfPages(await fillAdministrativeData(administrativeTemplate, font, model));
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain('Martín Fernández, Hijo 4');
    expect(pages[0]).not.toContain('Hijo 5');
    expect(pages[0]).toContain('IBAN: DE89 3704 0044 0532 0130 00');
    expect(pages[1]).toContain('Hoja anexa — 3. Familiares (continuación)');
    expect(pages[1]).toContain('Martín Fernández, Hijo 5');
    expect(pages[1]).toContain('Martín Fernández, Hijo 6');
  });

  it('sin datos devuelve el impreso en blanco', async () => {
    const pdf = await fillAdministrativeData(
      administrativeTemplate,
      font,
      EMPTY_CONTRACT_FORMS.administrativeData,
    );
    expect(pdfPages(pdf)).toHaveLength(1);
    await expectNoForm(pdf);
  });
});

describe('fillIrpf145', () => {
  it('rellena igual el ejemplar para la empresa y el del perceptor', async () => {
    const pdf = await fillIrpf145(irpfTemplate, font, forms.irpf145);
    const pages = pdfPages(pdf);
    expect(pages).toHaveLength(2);
    for (const text of pages) {
      for (const expected of [
        '12345678Z',
        'Fernández Gómez, Lucía',
        '1995',
        '87654321X',
        '15/10/2026',
        '2021',
        '2024',
        '1950',
        '1.200,00 €',
        'Cáceres',
        'octubre',
      ]) {
        expect(text).toContain(expected);
      }
    }
    expect(pages[1]).toContain('Ejemplar para el perceptor');
    await expectNoForm(pdf);
  });

  it('pasa a una hoja anexa los descendientes y ascendientes que no caben', async () => {
    const model: Irpf145Model = {
      ...forms.irpf145,
      descendants: Array.from({ length: 6 }, (_, index) => ({
        birthYear: 2010 + index,
        adoptionYear: null,
        disability: index === 5 ? 'from65' : 'none',
        reducedMobility: false,
        exclusiveCustody: false,
      })),
      ascendants: Array.from({ length: 3 }, (_, index) => ({
        birthYear: 1940 + index,
        disability: 'none',
        reducedMobility: false,
        cohabitingDescendants: 2,
      })),
    };
    const pages = pdfPages(await fillIrpf145(irpfTemplate, font, model));
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain('2013');
    expect(pages[0]).not.toContain('2014');
    expect(pages[2]).toContain('Hoja anexa — Modelo 145 (continuación)');
    expect(pages[2]).toContain('2014');
    expect(pages[2]).toContain('2015 ≥ 65 %');
    expect(pages[2]).toContain('3. Ascendientes (del tercero en adelante)');
    expect(pages[2]).toContain('1942');
  });

  it('sin datos devuelve las dos páginas en blanco', async () => {
    const pdf = await fillIrpf145(irpfTemplate, font, EMPTY_CONTRACT_FORMS.irpf145);
    expect(pdfPages(pdf)).toHaveLength(2);
    await expectNoForm(pdf);
  });
});

describe('fitText', () => {
  it('reduce la letra hasta 6 pt y después recorta con "…"', async () => {
    const doc = await PDFDocument.create();
    const { default: fontkit } = await import('@pdf-lib/fontkit');
    doc.registerFontkit(fontkit);
    const embedded = await doc.embedFont(font, { subset: true });
    expect(fitText(embedded, 'Corto', 10, 100)).toEqual({ text: 'Corto', size: 10 });
    const shrunk = fitText(embedded, 'Un texto algo más largo', 10, 80);
    expect(shrunk.size).toBeLessThan(10);
    expect(shrunk.size).toBeGreaterThanOrEqual(6);
    const cut = fitText(embedded, 'Un texto larguísimo que no cabe de ninguna manera', 10, 60);
    expect(cut.size).toBe(6);
    expect(cut.text.endsWith('…')).toBe(true);
    expect(embedded.widthOfTextAtSize(cut.text, 6)).toBeLessThanOrEqual(60);
  });
});
