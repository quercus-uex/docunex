// CVN sintéticos para las pruebas, con la estructura del CVN-XML que exporta el editor de la FECYT
// (véase src/merits/cvn/cvn-codes.ts). Las personas y los méritos son inventados.
import { crc32, deflateRawSync } from 'node:zlib';
import { PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

function escape(value: string | number): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Dato con código: `<Name code="…"><Item>valor</Item></Name>`. */
const leaf = (tag: string, code: string, value: string | number) =>
  `<${tag} code="${code}"><Item>${escape(value)}</Item></${tag}>`;

export interface CvnPerson {
  given?: string;
  first?: string;
  second?: string;
  signature?: string;
  order?: number;
  role?: string;
}

export const cvn = {
  item: (code: string, ...fields: string[]) =>
    `<CvnItem><CvnItemID><CVNPK><Item>${code}</Item></CVNPK></CvnItemID>${fields.join('')}</CvnItem>`,
  /** Subapartado de tipo `type` (`CodeCVNItem`). */
  link: (type: string, ...fields: string[]) =>
    `<Link><CvnItemID><CodeCVNItem><Item>${type}</Item></CodeCVNItem></CvnItemID>${fields.join('')}</Link>`,
  title: (code: string, name: string, identification?: string) =>
    `<Title>${leaf('Name', code, name)}${identification ? leaf('Identification', code, identification) : ''}<Type>000</Type><Category>000</Category></Title>`,
  subtype: (code: string, subtype1: string, subtype2?: string) =>
    `<Subtype>${leaf('SubType1', code, subtype1)}${subtype2 ? leaf('SubType2', code, subtype2) : ''}</Subtype>`,
  filter: (code: string, value: string, type = '000') =>
    `<Filter>${leaf('Type', code, type)}${leaf('Value', code, value)}</Filter>`,
  entity: (code: string, name: string) => `<Entity>${leaf('EntityName', code, name)}</Entity>`,
  /** Fecha: `OnlyDate`, `StartDate` o `EndDate`, con día (`2020-05-14`) o solo año (`2020`). */
  date: (code: string, value: string, kind = 'OnlyDate') =>
    `<Date><Moment><Item>OTHERS</Item></Moment><${kind}>${leaf(value.length === 4 ? 'Year' : 'DayMonthYear', code, value)}</${kind}></Date>`,
  period: (startCode: string, start: string, end?: [string, string], duration?: [string, string]) =>
    `<Date><Moment><Item>OTHERS</Item></Moment><StartDate>${leaf('DayMonthYear', startCode, start)}</StartDate>` +
    (end ? `<EndDate>${leaf('DayMonthYear', end[0], end[1])}</EndDate>` : '') +
    (duration
      ? `${leaf('Duration', duration[0], duration[1])}<DurationType>010</DurationType>`
      : '') +
    '</Date>',
  author: (code: string, person: CvnPerson) =>
    '<Author>' +
    (person.given ? leaf('GivenName', code, person.given) : '') +
    (person.first ? leaf('FirstFamilyName', code, person.first) : '') +
    (person.second ? leaf('SecondFamilyName', code, person.second) : '') +
    (person.signature ? leaf('Signature', code, person.signature) : '') +
    (person.order ? leaf('SignatureOrder', code, person.order) : '') +
    `<Roll>${person.role ?? '050'}</Roll></Author>`,
  place: (city?: [string, string], country?: [string, number]) =>
    '<Place><Moment><Item>000</Item></Moment>' +
    (city ? leaf('City', city[0], city[1]) : '') +
    (country ? leaf('CountryCode', country[0], country[1]) : '') +
    '</Place>',
  location: (volumeCode: string, volume: string, pagesCode: string, first: string, last: string) =>
    `<Location>${leaf('Volume', volumeCode, volume)}${leaf('InitialPage', pagesCode, first)}${leaf('FinalPage', pagesCode, last)}</Location>`,
  externalId: (typeCode: string, type: string, valueCode: string, value: string) =>
    `<ExternalPK>${leaf('Type', typeCode, type)}${leaf('Code', valueCode, value)}</ExternalPK>`,
  /** Indicio de calidad; los booleanos son `Measure` 1/0 con `Type` 050. */
  quality: (code: string, measure: string | number, type = '050', extra = '') =>
    `<Quality>${leaf('Measure', code, measure)}${leaf('Type', code, type)}${extra}</Quality>`,
  agency: (code: string, value: string) => leaf('Agency', code, value),
  maxValue: (code: string, value: number) => leaf('MaxValue', code, value),
  scope: (code: string, value: string) => `<Scope>${leaf('Type', code, value)}</Scope>`,
  collaborators: (code: string, count: number) =>
    `<Collaborator>${leaf('Type', code, '000')}${leaf('Value', code, count)}</Collaborator>`,
  /** Documento completo, con el espacio de nombres y el titular del CVN. */
  document: (holder: CvnPerson, ...items: string[]) =>
    '<?xml version="1.0" encoding="UTF-8"?>\r\n' +
    '<tns:CVN xsi:schemaLocation="http://cv.normalizado.org/cvn CVN.xsd" ' +
    'xmlns:tns="http://cv.normalizado.org/cvn" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<Version><VersionID><CodificationVersion code="000.020.000.080"><Item>1.4.3</Item></CodificationVersion></VersionID></Version>' +
    '<Agent><Identification><PersonalIdentification>' +
    (holder.given ? leaf('GivenName', '000.010.000.020', holder.given) : '') +
    (holder.first ? leaf('FirstFamilyName', '000.010.000.010', holder.first) : '') +
    (holder.second ? leaf('SecondFamilyName', '000.010.000.010', holder.second) : '') +
    `</PersonalIdentification></Identification></Agent>${items.join('\r\n')}</tns:CVN>`,
};

/**
 * ZIP con un solo fichero, como el del editor de la FECYT: comprimido con deflate y con los tamaños
 * solo en el descriptor de datos y en el directorio central (a cero en la cabecera local).
 */
export function zipSingle(name: string, contents: Buffer): Buffer {
  return zipFiles([[name, contents]]);
}

/** ZIP con estos ficheros, comprimidos con deflate como en {@link zipSingle}. */
export function zipFiles(files: Array<[name: string, contents: Buffer]>): Buffer {
  const parts: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, contents] of files) {
    const fileName = Buffer.from(name, 'utf8');
    const compressed = deflateRawSync(contents, { level: 9 });
    const crc = crc32(contents);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0808, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(fileName.length, 26);
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc, 4);
    descriptor.writeUInt32LE(compressed.length, 8);
    descriptor.writeUInt32LE(contents.length, 12);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0808, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(contents.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, fileName, compressed, descriptor);
    centrals.push(central, fileName);
    offset += local.length + fileName.length + compressed.length + descriptor.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

/**
 * PDF como el que genera el editor de la FECYT: unas páginas de texto y el CVN-XML en la entrada
 * `/CVN-XML` del diccionario `/Info` (un ZIP con `cv.xml`, en base64). Con `attach`, el XML va
 * además como fichero adjunto, por si versiones nuevas del editor lo hacen así. Con `zip`, ese ZIP
 * va en `/CVN-XML` en lugar del que se hace con el XML.
 */
export async function makeCvnPdf(
  xml: string | null,
  { attach = false, zip }: { attach?: boolean; zip?: Buffer } = {},
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage().drawText('Curriculum vitae normalizado', { x: 50, y: 750, size: 18, font });
  pdf.setAuthor('FECYT - Editor CVN de FECYT');
  const payload = zip ?? (xml !== null && !attach ? zipSingle('cv.xml', Buffer.from(xml)) : null);
  if (payload) {
    const info = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
    info.set(PDFName.of('CVN-XML'), PDFString.of(payload.toString('base64')));
  }
  if (xml !== null && attach) {
    await pdf.attach(Buffer.from(xml, 'utf8'), 'cvn.xml', { mimeType: 'application/xml' });
  }
  return Buffer.from(await pdf.save());
}
