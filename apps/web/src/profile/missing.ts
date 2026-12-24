import {
  CONTRACT_PROFILE_FIELDS,
  type ProcedureKind,
  type ProfileDto,
  PROFILE_REQUIRED_FIELDS,
} from '@docunex/shared';
import type { ProfileTab } from './form';

/**
 * Dato del perfil que puede exigir un trámite: un campo del perfil, el pasaporte (ciudadanos de
 * fuera de la UE) o la situación familiar del Modelo 145.
 */
export type ProfileFieldKey =
  | keyof typeof PROFILE_REQUIRED_FIELDS
  | keyof typeof CONTRACT_PROFILE_FIELDS
  | 'passport'
  | 'familySituation';

export const PROFILE_FIELD_LABELS: Record<ProfileFieldKey, string> = {
  ...PROFILE_REQUIRED_FIELDS,
  ...CONTRACT_PROFILE_FIELDS,
  passport: 'Nº de pasaporte',
  familySituation: 'Situación familiar (Modelo 145)',
};

/** Grupos cortos en los que se piden los datos que faltan, con la pestaña del perfil de cada uno. */
export const PROFILE_FIELD_GROUPS: readonly {
  title: string;
  tab: ProfileTab;
  keys: readonly ProfileFieldKey[];
}[] = [
  {
    title: 'Identificación',
    tab: 'personal',
    keys: [
      'lastNames',
      'firstName',
      'dni',
      'birthDate',
      'birthPlace',
      'birthProvince',
      'nationality',
      'citizenship',
      'passport',
      'maritalStatus',
      'idIssuePlace',
      'idIssueDate',
    ],
  },
  { title: 'Contacto', tab: 'personal', keys: ['email', 'phone'] },
  { title: 'Domicilio', tab: 'personal', keys: ['address', 'postalCode', 'city', 'province'] },
  { title: 'Copia del DNI', tab: 'personal', keys: ['idDocumentId'] },
  { title: 'Titulación', tab: 'degree', keys: ['degree', 'degreeUniversity'] },
  {
    title: 'Seguridad Social',
    tab: 'payroll',
    keys: ['socialSecurityRegime', 'socialSecurityNumber'],
  },
  { title: 'Cuenta bancaria', tab: 'payroll', keys: ['iban', 'bankName'] },
  { title: 'IRPF (Modelo 145)', tab: 'tax', keys: ['familySituation'] },
];

function keysOf<T extends object>(object: T): (keyof T)[] {
  return Object.keys(object) as (keyof T)[];
}

/** Datos del perfil (guardado) que faltan para un tipo de trámite, en el orden del perfil. */
export function missingProfileKeys(
  profile: Pick<
    ProfileDto,
    keyof typeof CONTRACT_PROFILE_FIELDS | 'idDocumentId' | 'passport' | 'tax'
  >,
  kind: ProcedureKind,
): ProfileFieldKey[] {
  if (kind === 'pci_application') {
    return keysOf(PROFILE_REQUIRED_FIELDS).filter((key) => profile[key] === null);
  }
  const missing: ProfileFieldKey[] = keysOf(CONTRACT_PROFILE_FIELDS).filter(
    (key) => profile[key] === null,
  );
  if (profile.citizenship === 'other' && profile.passport === null) missing.push('passport');
  if (profile.tax.familySituation === null) missing.push('familySituation');
  return missing;
}

/** Datos pendientes de cada pestaña del perfil, contando lo que piden todos los trámites. */
export function pendingByTab(
  profile: Parameters<typeof missingProfileKeys>[0],
): Record<ProfileTab, ProfileFieldKey[]> {
  const missing = new Set([
    ...missingProfileKeys(profile, 'pci_application'),
    ...missingProfileKeys(profile, 'contract_formalization'),
  ]);
  const result: Record<ProfileTab, ProfileFieldKey[]> = {
    personal: [],
    degree: [],
    family: [],
    payroll: [],
    tax: [],
  };
  for (const group of PROFILE_FIELD_GROUPS) {
    for (const key of group.keys) if (missing.has(key)) result[group.tab].push(key);
  }
  return result;
}

/** Cuántos de los datos que piden los trámites tiene ya el perfil. */
export function profileCompleteness(profile: Parameters<typeof missingProfileKeys>[0]): {
  total: number;
  missing: ProfileFieldKey[];
} {
  const missing = [
    ...new Set([
      ...missingProfileKeys(profile, 'pci_application'),
      ...missingProfileKeys(profile, 'contract_formalization'),
    ]),
  ];
  // Campos de la contratación, la copia del DNI, la situación familiar y, si hace falta, el pasaporte.
  const total =
    keysOf(CONTRACT_PROFILE_FIELDS).length + 2 + (profile.citizenship === 'other' ? 1 : 0);
  return { total, missing };
}
