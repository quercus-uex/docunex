import { formatIban, spanishIbanParts } from '@docunex/shared';
import type { AdministrativeDataModel } from '../contract/models.js';
import { formatDate, fullName, longDateParts } from '../format.js';
import { fillOfficialPdf, type OverlayEntry } from './overlay.js';

/**
 * Impreso nº 11 "Datos administrativos y económicos" (`assets/forms/datos-administrativos-11.pdf`).
 * Las posiciones salen de los campos del formulario original: `[x, y, ancho]` en la página 1.
 */

type Slot = readonly [x: number, y: number, width: number];

const SIZE = 10;
/** Línea base sobre la línea del impreso en los campos de 12 pt de alto. */
const BASELINE = 2;
/** Separación entre la etiqueta y el valor. */
const PADDING = 2;

const SLOTS = {
  name: [173, 686, 242],
  nif: [442, 686, 77],
  address: [125, 673, 394],
  city: [125, 661, 226],
  province: [403, 661, 116],
  postalCode: [143, 648, 83],
  landline: [291, 648, 100],
  phone: [425, 648, 94],
  // El campo mide 116 pt, pero a la derecha de la línea no hay nada: se deja que se alargue.
  email: [168, 636, 350],
  category: [193, 572, 326],
  department: [149, 560, 370],
  center: [204, 547, 315],
  birthPlace: [126, 351, 209],
  birthProvince: [403, 351, 116],
  birthDay: [175, 338, 20],
  // No hay campo para el mes: va entre las dos barras.
  birthMonth: [196, 338, 16],
  birthYear: [217, 338, 57],
  maritalStatus: [335, 338, 115],
  // Tampoco hay campo para el nº de hijos: va entre "Nº" y "hijos".
  childrenCount: [464, 338, 30],
  regime: [353, 325, 166],
  socialSecurityNumber: [222, 313, 198],
  bank: [160, 239, 359],
  branchAddress: [187, 227, 187],
  branchCity: [425, 227, 94],
  branchProvince: [123, 214, 204],
  branchPostalCode: [394, 214, 94],
  place: [138, 148, 83],
  day: [235, 148, 28],
  month: [280, 149, 115],
  year: [425, 148, 55],
} as const satisfies Record<string, Slot>;

/** Filas de la tabla de familiares (y de cada fila, de 16 pt de alto) y sus columnas. */
const FAMILY_ROWS = [463, 446, 428, 411];
const FAMILY_COLUMNS = {
  name: [79, 204],
  relationship: [284, 76],
  birthDate: [362, 76],
  dependent: [440, 85],
} as const;

/** Casillas del IBAN después del "ES" impreso: 2 de control, entidad, sucursal, DC y cuenta. */
const IBAN_BOXES = [
  142, 155, 180, 192, 205, 217, 242, 255, 267, 280, 305, 317, 342, 355, 367, 379, 392, 404, 417,
  430, 442, 454,
];
const IBAN_Y = 169;
const IBAN_BOX_WIDTH = 10;

const yesNo = (value: boolean) => (value ? 'Sí' : 'No');

/** Rellena el impreso nº 11 con los datos del modelo. */
export async function fillAdministrativeData(
  template: Uint8Array,
  font: Uint8Array,
  model: AdministrativeDataModel,
): Promise<Uint8Array> {
  const { applicant, position, bank } = model;
  const entries: OverlayEntry[] = [];
  const put = (slot: Slot, text: string | number | null | undefined, center = false) => {
    if (text === null || text === undefined || text === '') return;
    const [x, y, width] = slot;
    entries.push({
      page: 0,
      x: center ? x : x + PADDING,
      y: y + BASELINE,
      width: center ? width : width - PADDING,
      text: String(text),
      ...(center && { align: 'center' }),
    });
  };

  put(SLOTS.name, fullName(applicant));
  put(SLOTS.nif, applicant.dni ?? applicant.passport);
  put(SLOTS.address, applicant.address);
  put(SLOTS.city, applicant.city);
  put(SLOTS.province, applicant.province);
  put(SLOTS.postalCode, applicant.postalCode);
  put(SLOTS.landline, applicant.landline);
  put(SLOTS.phone, applicant.phone);
  put(SLOTS.email, applicant.email);

  put(SLOTS.category, position.category);
  put(SLOTS.department, position.department);
  put(SLOTS.center, position.center);

  for (const [index, member] of model.family.slice(0, FAMILY_ROWS.length).entries()) {
    const y = FAMILY_ROWS[index]! + 5;
    const cell = ([x, width]: readonly [number, number], text: string, center = true) =>
      entries.push({
        page: 0,
        x: x + 3,
        y,
        width: width - 6,
        text,
        ...(center && { align: 'center' }),
      });
    cell(FAMILY_COLUMNS.name, member.name, false);
    cell(FAMILY_COLUMNS.relationship, member.relationship);
    cell(FAMILY_COLUMNS.birthDate, formatDate(member.birthDate));
    cell(FAMILY_COLUMNS.dependent, yesNo(member.dependent));
  }

  const birth = applicant.birthDate?.split('-');
  put(SLOTS.birthPlace, applicant.birthPlace);
  put(SLOTS.birthProvince, applicant.birthProvince);
  put(SLOTS.birthDay, birth?.[2], true);
  put(SLOTS.birthMonth, birth?.[1], true);
  put(SLOTS.birthYear, birth?.[0], true);
  put(SLOTS.maritalStatus, applicant.maritalStatus);
  put(SLOTS.childrenCount, model.childrenCount, true);
  put(SLOTS.regime, model.socialSecurityRegime);
  put(SLOTS.socialSecurityNumber, model.socialSecurityNumber);

  put(SLOTS.bank, bank.name);
  put(SLOTS.branchAddress, bank.branchAddress);
  put(SLOTS.branchCity, bank.branchCity);
  put(SLOTS.branchProvince, bank.branchProvince);
  put(SLOTS.branchPostalCode, bank.branchPostalCode);
  if (bank.iban) {
    const parts = spanishIbanParts(bank.iban);
    if (parts) {
      const digits = [parts.check, parts.bank, parts.branch, parts.control, parts.account].join('');
      for (const [index, x] of IBAN_BOXES.entries()) {
        entries.push({
          page: 0,
          x,
          y: IBAN_Y + 4.5,
          width: IBAN_BOX_WIDTH,
          size: 10,
          text: digits[index] ?? '',
          align: 'center',
        });
      }
    } else {
      // IBAN extranjero: no cabe en las casillas del español; se escribe entero sobre ellas, a la
      // derecha de los rótulos "Entidad Sucursal DC".
      entries.push({
        page: 0,
        x: 345,
        y: 194,
        width: 215,
        text: `IBAN: ${formatIban(bank.iban)}`,
      });
    }
  }

  const date = longDateParts(model.date);
  put(SLOTS.place, model.place);
  put(SLOTS.day, date?.day, true);
  put(SLOTS.month, date?.month, true);
  put(SLOTS.year, date?.year, true);

  const extra = model.family.slice(FAMILY_ROWS.length);
  return fillOfficialPdf(template, font, entries, {
    title: 'Datos administrativos y económicos (impreso nº 11)',
    author: fullName(applicant) || null,
    subject:
      'Datos administrativos y económicos para la contratación en la Universidad de Extremadura',
    size: SIZE,
    annex:
      extra.length > 0
        ? {
            title: 'Hoja anexa — 3. Familiares (continuación)',
            subtitle: [fullName(applicant), applicant.dni].filter(Boolean).join(' · ') || null,
            tables: [
              {
                title: 'Familiares (cónyuge e hijos)',
                columns: [
                  { label: 'Apellidos y Nombre', width: 210 },
                  { label: 'Parentesco', width: 85 },
                  { label: 'Fecha Nacimiento', width: 95 },
                  { label: '¿Está a su cargo?', width: 93 },
                ],
                rows: extra.map((member) => [
                  member.name,
                  member.relationship,
                  formatDate(member.birthDate),
                  yesNo(member.dependent),
                ]),
              },
            ],
          }
        : null,
  });
}
