import type { DisabilityDegree, FamilySituation } from '@docunex/shared';
import type { Irpf145Model } from '../contract/models.js';
import { formatAmount, formatDate, longDateParts } from '../format.js';
import { fillOfficialPdf, type OverlayAnnexTable, type OverlayEntry } from './overlay.js';

/**
 * Modelo 145 de la AEAT, versión de 2025 (`assets/forms/modelo-145-v25.pdf`). Tiene dos páginas
 * iguales (ejemplar para la empresa y para el perceptor) que se rellenan igual. Los campos del
 * formulario original están incompletos y mal colocados, así que las posiciones se han medido sobre
 * las casillas impresas: `x` y `ancho` de cada hueco y la `y` de su línea base (o el centro de cada
 * casilla que se marca con una X).
 */

type Slot = readonly [x: number, y: number, width: number];
type Point = readonly [x: number, y: number];

const SIZE = 9;
const SIGNATURE_SIZE = 8;

const SLOTS = {
  nif: [33, 704, 124],
  name: [177, 704, 312],
  birthYear: [506, 704, 56],
  spouseNif: [406, 628.5, 96],
  mobilityDate: [478, 560, 85],
  spousePension: [478, 248.7, 84],
  childSupport: [478, 236.9, 84],
  place: [43, 118, 115],
  day: [165, 118, 12],
  month: [186, 118, 63],
  year: [258.5, 118, 18],
  signedBy: [70, 70.5, 208],
} as const satisfies Record<string, Slot>;

/** Casillas de la situación familiar. La 3 vale también para no manifestarla. */
const SITUATION_BOXES: Record<FamilySituation, Point> = {
  single_parent: [557.7, 674.2],
  dependent_spouse: [557.7, 649.6],
  other: [557.7, 613.8],
  undisclosed: [557.7, 613.8],
};

/** Discapacidad y movilidad reducida del perceptor. */
const DISABILITY_BOXES = { from33: [300.4, 590], from65: [397.6, 590] } as const;
const REDUCED_MOBILITY_BOX: Point = [557.9, 590];
const HOUSING_LOAN_BOX: Point = [557.8, 185.9];

/** Apartado 2: centro de cada fila y de cada columna. */
const DESCENDANT_ROWS = [459.8, 447.8, 435.7, 423.6];
const DESCENDANT_COLUMNS = {
  birthYear: [29.5, 43],
  adoptionYear: [83.4, 43],
  from33: 183,
  from65: 256,
  reducedMobility: 355.4,
  exclusiveCustody: 495.5,
} as const;

/** Apartado 3 (sin campos en el original). */
const ASCENDANT_ROWS = [308.6, 296.8];
const ASCENDANT_COLUMNS = {
  birthYear: [28.8, 43],
  from33: 182.8,
  from65: 255.4,
  reducedMobility: 355,
  cohabitingDescendants: [489.9, 10.5],
} as const;

/** Distancia del centro de una fila a la línea base de un texto de 9 pt. */
const CENTER_TO_BASELINE = 3.2;

const DISABILITY_SHORT: Record<DisabilityDegree, string> = {
  none: '',
  from33: '≥ 33 % y < 65 %',
  from65: '≥ 65 %',
};

const year = (value: number | null) => (value === null ? '' : String(value));
const yes = (value: boolean) => (value ? 'Sí' : '');

/** Rellena las dos páginas del Modelo 145 con los datos del modelo. */
export async function fillIrpf145(
  template: Uint8Array,
  font: Uint8Array,
  model: Irpf145Model,
): Promise<Uint8Array> {
  const page: OverlayEntry[] = [];
  const put = (
    [x, y, width]: Slot,
    text: string | null | undefined,
    align: 'left' | 'center' = 'left',
    size = SIZE,
  ) => {
    if (text) page.push({ page: 0, x, y, width, text, align, size });
  };
  const mark = ([x, y]: Point) => page.push({ page: 0, x, y, mark: true });
  const cell = ([x, width]: readonly [number, number], rowCenter: number, text: string) => {
    if (text) put([x, rowCenter - CENTER_TO_BASELINE, width], text, 'center');
  };

  put(SLOTS.nif, model.nif);
  put(SLOTS.name, model.name);
  put(SLOTS.birthYear, year(model.birthYear), 'center');
  if (model.familySituation) mark(SITUATION_BOXES[model.familySituation]);
  if (model.familySituation === 'dependent_spouse') put(SLOTS.spouseNif, model.spouseNif, 'center');
  if (model.disability !== 'none') mark(DISABILITY_BOXES[model.disability]);
  if (model.reducedMobility) mark(REDUCED_MOBILITY_BOX);
  if (model.geographicMobility) put(SLOTS.mobilityDate, formatDate(model.mobilityDate), 'center');

  for (const [index, child] of model.descendants.slice(0, DESCENDANT_ROWS.length).entries()) {
    const center = DESCENDANT_ROWS[index]!;
    cell(DESCENDANT_COLUMNS.birthYear, center, year(child.birthYear));
    cell(DESCENDANT_COLUMNS.adoptionYear, center, year(child.adoptionYear));
    if (child.disability !== 'none') mark([DESCENDANT_COLUMNS[child.disability], center]);
    if (child.reducedMobility) mark([DESCENDANT_COLUMNS.reducedMobility, center]);
    if (child.exclusiveCustody) mark([DESCENDANT_COLUMNS.exclusiveCustody, center]);
  }
  for (const [index, ascendant] of model.ascendants.slice(0, ASCENDANT_ROWS.length).entries()) {
    const center = ASCENDANT_ROWS[index]!;
    cell(ASCENDANT_COLUMNS.birthYear, center, year(ascendant.birthYear));
    if (ascendant.disability !== 'none') mark([ASCENDANT_COLUMNS[ascendant.disability], center]);
    if (ascendant.reducedMobility) mark([ASCENDANT_COLUMNS.reducedMobility, center]);
    if (ascendant.cohabitingDescendants !== null) {
      cell(
        ASCENDANT_COLUMNS.cohabitingDescendants,
        center,
        String(ascendant.cohabitingDescendants),
      );
    }
  }

  put(SLOTS.spousePension, formatAmount(model.spousePension), 'center');
  put(SLOTS.childSupport, formatAmount(model.childSupport), 'center');
  if (model.housingLoan) mark(HOUSING_LOAN_BOX);

  const date = longDateParts(model.date);
  // El apartado 6 tiene la letra más pequeña que el resto.
  put(SLOTS.place, model.place, 'left', SIGNATURE_SIZE);
  put(SLOTS.day, date?.day, 'center', SIGNATURE_SIZE);
  put(SLOTS.month, date?.month, 'center', SIGNATURE_SIZE);
  put(SLOTS.year, date?.year, 'center', SIGNATURE_SIZE);
  put(SLOTS.signedBy, model.name, 'left', SIGNATURE_SIZE);

  // Las dos páginas (ejemplar para la empresa y para el perceptor) llevan lo mismo.
  const entries = [0, 1].flatMap((index) => page.map((entry) => ({ ...entry, page: index })));

  const tables: OverlayAnnexTable[] = [];
  const extraDescendants = model.descendants.slice(DESCENDANT_ROWS.length);
  if (extraDescendants.length > 0) {
    tables.push({
      title: '2. Hijos y otros descendientes (del quinto en adelante)',
      columns: [
        { label: 'Año de nacimiento', width: 80 },
        { label: 'Año de adopción o acogimiento', width: 130 },
        { label: 'Discapacidad', width: 95 },
        { label: 'Movilidad reducida', width: 90 },
        { label: 'Cómputo por entero', width: 88 },
      ],
      rows: extraDescendants.map((child) => [
        year(child.birthYear),
        year(child.adoptionYear),
        DISABILITY_SHORT[child.disability],
        yes(child.reducedMobility),
        yes(child.exclusiveCustody),
      ]),
    });
  }
  const extraAscendants = model.ascendants.slice(ASCENDANT_ROWS.length);
  if (extraAscendants.length > 0) {
    tables.push({
      title: '3. Ascendientes (del tercero en adelante)',
      columns: [
        { label: 'Año de nacimiento', width: 80 },
        { label: 'Discapacidad', width: 95 },
        { label: 'Movilidad reducida', width: 90 },
        { label: 'Convivencia con otros descendientes', width: 218 },
      ],
      rows: extraAscendants.map((ascendant) => [
        year(ascendant.birthYear),
        DISABILITY_SHORT[ascendant.disability],
        yes(ascendant.reducedMobility),
        ascendant.cohabitingDescendants === null ? '' : String(ascendant.cohabitingDescendants),
      ]),
    });
  }

  return fillOfficialPdf(template, font, entries, {
    title: 'Modelo 145. Comunicación de datos al pagador',
    author: model.name,
    subject: 'Retenciones sobre rendimientos del trabajo (artículo 88 del Reglamento del IRPF)',
    size: SIZE,
    annex:
      tables.length > 0
        ? {
            title: 'Hoja anexa — Modelo 145 (continuación)',
            subtitle: [model.name, model.nif].filter(Boolean).join(' · ') || null,
            tables,
          }
        : null,
  });
}
