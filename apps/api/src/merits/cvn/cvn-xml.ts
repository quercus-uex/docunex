import { XMLParser } from 'fast-xml-parser';
import { CvnImportError, NOT_A_CVN } from './cvn-source.js';

/**
 * Lectura del CVN-XML (FECYT, «Manual de Especificaciones Técnicas CVN» v1.4.3 y su
 * `CVNTreeModel.xml`). Cada apartado del CV es un `<CvnItem>` cuyo código
 * (`<CvnItemID><CVNPK><Item>060.010.010.000</Item></CVNPK>`) dice qué es. Cada dato es un elemento
 * con el atributo `code` y el valor en un hijo `<Item>`, dentro de propiedades genéricas (`Title`,
 * `Date`, `Author`, `ExternalPK`, `Quality`…), a veces en un subapartado `<Link>` (la revista de un
 * artículo, el congreso de una ponencia…). El dato se identifica por su código, no por su posición.
 */

/** Elemento del XML, sin espacios de nombres. */
interface Element {
  tag: string;
  code: string | null;
  /** Valor: el texto de su `<Item>` o, si no tiene, su propio texto. */
  value: string | null;
  children: Element[];
}

/** Forma que da fast-xml-parser: hijos por etiqueta (siempre listas), texto y atributos. */
interface ParsedNode {
  [key: string]: ParsedNode[] | string | undefined;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  alwaysCreateTextNode: true,
  trimValues: true,
  isArray: (_name, _path, _leaf, isAttribute) => !isAttribute,
});

function toElement(tag: string, node: ParsedNode): Element {
  const children: Element[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === '#text' || key.startsWith('@_') || !Array.isArray(value)) continue;
    for (const child of value) children.push(toElement(key, child));
  }
  const text = typeof node['#text'] === 'string' ? node['#text'] : '';
  const item = children.find((child) => child.tag === 'Item');
  const value = (item ? item.value : text.trim()) || null;
  const code = node['@_code'] ?? node['@_Code'];
  return { tag, code: typeof code === 'string' ? code : null, value, children };
}

function* descendants(element: Element): Generator<Element> {
  for (const child of element.children) {
    yield child;
    yield* descendants(child);
  }
}

function childValue(element: Element, tag: string): string | null {
  return element.children.find((child) => child.tag === tag)?.value ?? null;
}

const DATE_TAGS = new Set(['DayMonthYear', 'MonthYear', 'Year']);

export interface CvnAuthor {
  givenName: string | null;
  firstFamilyName: string | null;
  secondFamilyName: string | null;
  signature: string | null;
  order: number | null;
  /** Papel (`Roll`), p. ej. `540` investigador principal o `310` director de tesis. */
  role: string | null;
}

export interface CvnExternalId {
  /** Tipo de identificador (`040` DOI, `010` ISSN, `020` ISBN…; véase `cvn-codes.ts`). */
  type: string | null;
  value: string;
}

/** Un apartado del CVN (o un subapartado `Link`) con acceso a sus datos por código. */
export class CvnNode {
  protected readonly element: Element;
  private all?: Element[];

  constructor(element: Element) {
    this.element = element;
  }

  /** Elementos de todo el apartado, incluidos sus subapartados. */
  private get elements(): Element[] {
    this.all ??= [...descendants(this.element)];
    return this.all;
  }

  private withCode(code: string, tag?: string): Element[] {
    return this.elements.filter((e) => e.code === code && (tag === undefined || e.tag === tag));
  }

  /** Primer valor con ese código (y esa etiqueta, si se indica). */
  text(code: string, tag?: string): string | null {
    for (const element of this.withCode(code, tag)) if (element.value) return element.value;
    return null;
  }

  /** Todos los valores con ese código, sin repetir (p. ej. varias entidades financiadoras). */
  texts(code: string, tag?: string): string[] {
    return [...new Set(this.withCode(code, tag).flatMap((element) => element.value ?? []))];
  }

  /** Fecha en ISO; las incompletas (`2020`, `2020-05`) se completan con el día 1. */
  date(code: string): string | null {
    for (const element of this.withCode(code)) {
      const iso = DATE_TAGS.has(element.tag) && element.value ? isoDate(element.value) : null;
      if (iso) return iso;
    }
    return null;
  }

  /** Duración (`P1Y3M15D`) en meses, con un decimal. */
  durationMonths(code: string): number | null {
    const value = this.text(code, 'Duration');
    return value ? durationToMonths(value) : null;
  }

  /** Personas (`Author`) con ese código, en el orden de firma. */
  authors(code: string): CvnAuthor[] {
    return this.elements
      .filter((e) => e.tag === 'Author' && e.children.some((child) => child.code === code))
      .map((author) => {
        const order = Number(childValue(author, 'SignatureOrder'));
        return {
          givenName: childValue(author, 'GivenName'),
          firstFamilyName: childValue(author, 'FirstFamilyName'),
          secondFamilyName: childValue(author, 'SecondFamilyName'),
          signature: childValue(author, 'Signature'),
          order: Number.isFinite(order) && order > 0 ? order : null,
          role: childValue(author, 'Roll'),
        };
      })
      .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
  }

  /** Identificadores (`ExternalPK`) con alguno de esos códigos: DOI, ISSN, ISBN, nº de solicitud… */
  externalIds(...codes: string[]): CvnExternalId[] {
    return this.elements
      .filter(
        (e) => e.tag === 'ExternalPK' && e.children.some((c) => c.code && codes.includes(c.code)),
      )
      .flatMap((pk) => {
        const value = childValue(pk, 'Code');
        return value ? [{ type: childValue(pk, 'Type'), value }] : [];
      });
  }

  /** Subapartados `Link` de ese tipo (`CodeCVNItem`), p. ej. `070` para los índices de calidad. */
  links(type: string): CvnNode[] {
    return this.elements
      .filter((e) => {
        if (e.tag !== 'Link') return false;
        const id = e.children.find((child) => child.tag === 'CvnItemID');
        return id !== undefined && childValue(id, 'CodeCVNItem') === type;
      })
      .map((link) => new CvnNode(link));
  }
}

export class CvnItem extends CvnNode {
  /** Código del apartado, p. ej. `060.010.010.000`. */
  readonly code: string;

  constructor(element: Element) {
    super(element);
    const id = element.children.find((child) => child.tag === 'CvnItemID');
    this.code = (id && childValue(id, 'CVNPK')) ?? '';
  }
}

/** `2020-05-14`, `2020-05-14T00:00:00+02:00`, `2020-05` o `2020` → ISO. */
export function isoDate(value: string): string | null {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value.trim());
  if (!match) return null;
  const [, year, month = '01', day = '01'] = match;
  const iso = `${year}-${month}-${day}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/** `P1Y3M15D` → 15,5 meses (con un decimal). */
export function durationToMonths(value: string): number | null {
  const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?$/i.exec(value.trim());
  if (!match || value.trim().toUpperCase() === 'P') return null;
  const [, years = '0', months = '0', days = '0'] = match;
  const total = Number(years) * 12 + Number(months) + Number(days) / (365.25 / 12);
  return Math.round(total * 10) / 10;
}

export interface ParsedCvn {
  /** Apartados, en el orden del documento. */
  items: CvnItem[];
  /** Datos personales del titular (`Agent`). */
  agent: CvnNode | null;
}

export function parseCvnXml(xml: string): ParsedCvn {
  let parsed: ParsedNode;
  try {
    parsed = parser.parse(xml) as ParsedNode;
  } catch {
    throw new CvnImportError('El XML del CVN está dañado y no se puede leer.');
  }
  const root = parsed.CVN;
  if (!Array.isArray(root) || !root[0]) throw new CvnImportError(NOT_A_CVN);
  const cvn = toElement('CVN', root[0]);
  const agent = cvn.children.find((child) => child.tag === 'Agent');
  return {
    items: cvn.children
      .filter((child) => child.tag === 'CvnItem')
      .map((child) => new CvnItem(child)),
    agent: agent ? new CvnNode(agent) : null,
  };
}
