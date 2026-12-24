import type { ProfileDto, ProfileInput } from '@docunex/shared';

/** Valores del formulario: cadenas vacías en lugar de `null` para los campos de texto. */
export function toFormValues(profile: ProfileDto): ProfileInput {
  const text = (value: string | null) => value ?? '';
  return {
    lastNames: text(profile.lastNames),
    firstName: text(profile.firstName),
    dni: text(profile.dni),
    birthDate: profile.birthDate,
    address: text(profile.address),
    postalCode: text(profile.postalCode),
    city: text(profile.city),
    province: text(profile.province),
    email: text(profile.email),
    phone: text(profile.phone),
    degree: text(profile.degree),
    department: text(profile.department),
    idDocumentId: profile.idDocumentId,
    degreeVerifications: profile.degreeVerifications.map(({ degreeName, code }) => ({
      degreeName,
      code,
    })),
    landline: text(profile.landline),
    nationality: text(profile.nationality),
    citizenship: profile.citizenship,
    passport: text(profile.passport),
    idIssuePlace: text(profile.idIssuePlace),
    idIssueDate: profile.idIssueDate,
    birthPlace: text(profile.birthPlace),
    birthProvince: text(profile.birthProvince),
    maritalStatus: profile.maritalStatus,
    degreeUniversity: text(profile.degreeUniversity),
    socialSecurityRegime: profile.socialSecurityRegime,
    socialSecurityNumber: text(profile.socialSecurityNumber),
    iban: text(profile.iban),
    bankName: text(profile.bankName),
    bankBranchAddress: text(profile.bankBranchAddress),
    bankBranchCity: text(profile.bankBranchCity),
    bankBranchProvince: text(profile.bankBranchProvince),
    bankBranchPostalCode: text(profile.bankBranchPostalCode),
    tax: { ...profile.tax, spouseNif: text(profile.tax.spouseNif) },
    familyMembers: profile.familyMembers.map(({ id: _id, ...member }) => member),
  };
}

/** Pestañas del perfil y los campos de cada una (para marcar las que tienen errores). */
export const PROFILE_TABS = {
  personal: [
    'lastNames',
    'firstName',
    'dni',
    'birthDate',
    'birthPlace',
    'birthProvince',
    'nationality',
    'citizenship',
    'passport',
    'idIssuePlace',
    'idIssueDate',
    'maritalStatus',
    'email',
    'phone',
    'landline',
    'address',
    'postalCode',
    'city',
    'province',
    'idDocumentId',
  ],
  degree: ['degree', 'degreeUniversity', 'department', 'degreeVerifications'],
  family: ['familyMembers'],
  payroll: [
    'socialSecurityRegime',
    'socialSecurityNumber',
    'iban',
    'bankName',
    'bankBranchAddress',
    'bankBranchCity',
    'bankBranchProvince',
    'bankBranchPostalCode',
  ],
  tax: ['tax'],
} as const satisfies Record<string, readonly (keyof ProfileInput)[]>;

export type ProfileTab = keyof typeof PROFILE_TABS;

/** Nombre de cada pestaña en la URL (`/perfil?seccion=familia`). */
export const PROFILE_TAB_PARAMS: Record<ProfileTab, string> = {
  personal: 'personal',
  degree: 'titulacion',
  family: 'familia',
  payroll: 'nomina',
  tax: 'irpf',
};
