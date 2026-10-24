import { z } from 'zod';
import { emailSchema } from './auth.js';
import { isoDateSchema, nullableFormat, nullableText } from './common.js';
import { isValidDni, normalizeDni } from './dni.js';
import { isValidIban, normalizeIban } from './iban.js';
import { isValidSocialSecurityNumber, normalizeSocialSecurityNumber } from './social-security.js';

export const dniSchema = z
  .string()
  .transform(normalizeDni)
  .refine(isValidDni, 'DNI/NIE no válido (comprueba la letra)');

export const ibanSchema = z
  .string()
  .transform(normalizeIban)
  .refine(isValidIban, 'IBAN no válido (comprueba los dígitos de control)');

const phoneSchema = z
  .string()
  .regex(/^\+?[\d\s]{9,20}$/, 'Teléfono no válido (solo dígitos, espacios y +)');

export const degreeVerificationSchema = z.object({
  degreeName: z.string().trim().min(1, 'Indica la titulación').max(255),
  code: z.string().trim().min(1, 'Indica el código o la URL de verificación').max(2000),
});

export const MAX_DEGREE_VERIFICATIONS = 10;

/**
 * Nacionalidad a efectos de la documentación de identidad que se exige para contratar: los españoles
 * aportan el DNI; los ciudadanos de la UE (o de Estados con libre circulación de trabajadores), además
 * el NIE; el resto, pasaporte, NIE y visado.
 */
export const CITIZENSHIPS = ['spanish', 'eu', 'other'] as const;
export type Citizenship = (typeof CITIZENSHIPS)[number];

export const CITIZENSHIP_LABELS: Record<Citizenship, string> = {
  spanish: 'Española',
  eu: 'De otro país de la Unión Europea o con libre circulación de trabajadores',
  other: 'De otro país',
};

export const MARITAL_STATUSES = [
  'single',
  'married',
  'civil_union',
  'separated',
  'divorced',
  'widowed',
] as const;
export type MaritalStatus = (typeof MARITAL_STATUSES)[number];

export const MARITAL_STATUS_LABELS: Record<MaritalStatus, string> = {
  single: 'Soltero/a',
  married: 'Casado/a',
  civil_union: 'Pareja de hecho',
  separated: 'Separado/a',
  divorced: 'Divorciado/a',
  widowed: 'Viudo/a',
};

export const SOCIAL_SECURITY_REGIMES = ['general', 'muface', 'other'] as const;
export type SocialSecurityRegime = (typeof SOCIAL_SECURITY_REGIMES)[number];

export const SOCIAL_SECURITY_REGIME_LABELS: Record<SocialSecurityRegime, string> = {
  general: 'Régimen General de la Seguridad Social',
  muface: 'MUFACE',
  other: 'Otra mutualidad',
};

/** Grado de discapacidad, en los tramos del Modelo 145. */
export const DISABILITY_DEGREES = ['none', 'from33', 'from65'] as const;
export type DisabilityDegree = (typeof DISABILITY_DEGREES)[number];

export const DISABILITY_DEGREE_LABELS: Record<DisabilityDegree, string> = {
  none: 'Sin discapacidad (o inferior al 33 %)',
  from33: 'Igual o superior al 33 % e inferior al 65 %',
  from65: 'Igual o superior al 65 %',
};

/** Situación familiar del apartado 1 del Modelo 145. */
export const FAMILY_SITUATIONS = [
  'single_parent',
  'dependent_spouse',
  'other',
  'undisclosed',
] as const;
export type FamilySituation = (typeof FAMILY_SITUATIONS)[number];

export const FAMILY_SITUATION_LABELS: Record<FamilySituation, string> = {
  single_parent:
    '1. Soltero/a, viudo/a, divorciado/a o separado/a legalmente con hijos menores de 18 años (o incapacitados) que conviven únicamente con usted',
  dependent_spouse:
    '2. Casado/a y no separado/a legalmente, y su cónyuge no obtiene rentas superiores a 1.500 € anuales',
  other:
    '3. Otra situación (incluye no tener hijos o que su cónyuge tenga rentas superiores a 1.500 €)',
  undisclosed: '3. Otra situación, sin manifestar la situación familiar',
};

/** Datos para el Modelo 145 (comunicación de datos al pagador para la retención del IRPF). */
export const taxDataSchema = z.object({
  familySituation: z.enum(FAMILY_SITUATIONS).nullable(),
  /** NIF del cónyuge, si la situación es la 2. */
  spouseNif: nullableFormat(dniSchema),
  disability: z.enum(DISABILITY_DEGREES),
  /** Movilidad reducida: necesita ayuda de terceras personas. */
  reducedMobility: z.boolean(),
  /** Desempleado/a que ha aceptado un puesto que exige cambiar de municipio de residencia. */
  geographicMobility: z.boolean(),
  /** Fecha del traslado de residencia, si hay movilidad geográfica. */
  mobilityDate: nullableFormat(isoDateSchema),
  /** Pensión compensatoria al cónyuge fijada por resolución judicial (€/año). */
  spousePension: z.number().nonnegative('No puede ser negativo').max(10_000_000).nullable(),
  /** Anualidades por alimentos a los hijos fijadas por resolución judicial (€/año). */
  childSupport: z.number().nonnegative('No puede ser negativo').max(10_000_000).nullable(),
  /** Pagos por préstamo de la vivienda habitual adquirida antes de 2013 con derecho a deducción. */
  housingLoan: z.boolean(),
});

export type TaxData = z.output<typeof taxDataSchema>;

export const EMPTY_TAX_DATA: TaxData = {
  familySituation: null,
  spouseNif: null,
  disability: 'none',
  reducedMobility: false,
  geographicMobility: false,
  mobilityDate: null,
  spousePension: null,
  childSupport: null,
  housingLoan: false,
};

/** Parentesco de un familiar: los de los impresos de datos administrativos y del Modelo 145. */
export const RELATIONSHIPS = ['spouse', 'child', 'ascendant'] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  spouse: 'Cónyuge',
  child: 'Hijo/a',
  ascendant: 'Ascendiente (padre, madre, abuelo/a)',
};

/** Palabra del parentesco en la tabla del impreso de datos administrativos. */
export const RELATIONSHIP_SHORT_LABELS: Record<Relationship, string> = {
  spouse: 'Cónyuge',
  child: 'Hijo/a',
  ascendant: 'Ascendiente',
};

export const familyMemberSchema = z.object({
  lastNames: z.string().trim().min(1, 'Indica los apellidos').max(150),
  firstName: z.string().trim().min(1, 'Indica el nombre').max(100),
  relationship: z.enum(RELATIONSHIPS),
  birthDate: nullableFormat(isoDateSchema),
  /** "¿Está a su cargo?" del impreso de datos administrativos. */
  dependent: z.boolean(),
  /** Convive con usted (descendientes y ascendientes del Modelo 145). */
  livesWithYou: z.boolean(),
  disability: z.enum(DISABILITY_DEGREES),
  reducedMobility: z.boolean(),
  /** Hijos adoptados o en acogimiento: fecha de adopción o acogimiento. */
  adoptionDate: nullableFormat(isoDateSchema),
  /** Hijos que conviven solo con usted, sin el otro progenitor ("cómputo por entero"). */
  exclusiveCustody: z.boolean(),
  /** Ascendientes: nº de descendientes con los que convive, incluido usted. */
  cohabitingDescendants: z.number().int().min(1).max(20).nullable(),
});

export type FamilyMemberInput = z.input<typeof familyMemberSchema>;
export type FamilyMemberData = z.output<typeof familyMemberSchema>;

export const MAX_FAMILY_MEMBERS = 20;

/** Cuerpo de `PUT /profile`. Todos los datos son opcionales para poder guardar el perfil a medias. */
export const profileInputSchema = z
  .object({
    lastNames: nullableText(150),
    firstName: nullableText(100),
    dni: nullableFormat(dniSchema),
    birthDate: nullableFormat(isoDateSchema),
    address: nullableText(255),
    postalCode: nullableFormat(z.string().regex(/^\d{5}$/, 'Código postal de 5 dígitos')),
    city: nullableText(100),
    province: nullableText(100),
    email: nullableFormat(emailSchema),
    phone: nullableFormat(phoneSchema),
    degree: nullableText(255),
    /** Departamento de la UEx: filtra las plazas que se buscan en la web de la universidad. */
    department: nullableText(255).optional().default(null),
    idDocumentId: z.uuid().nullable(),
    degreeVerifications: z
      .array(degreeVerificationSchema)
      .max(MAX_DEGREE_VERIFICATIONS, `Máximo ${MAX_DEGREE_VERIFICATIONS} titulaciones`),

    // Datos que piden los impresos de contratación. Opcionales para no romper clientes antiguos.
    landline: nullableFormat(phoneSchema).optional().default(null),
    nationality: nullableText(100).optional().default(null),
    citizenship: z.enum(CITIZENSHIPS).nullable().optional().default(null),
    /** Nº de pasaporte (ciudadanos de fuera de la UE). */
    passport: nullableText(30).optional().default(null),
    /** Lugar y fecha de expedición del DNI (declaración jurada de incompatibilidades). */
    idIssuePlace: nullableText(100).optional().default(null),
    idIssueDate: nullableFormat(isoDateSchema).optional().default(null),
    birthPlace: nullableText(100).optional().default(null),
    /** Provincia (o país, si se nació fuera de España). */
    birthProvince: nullableText(100).optional().default(null),
    maritalStatus: z.enum(MARITAL_STATUSES).nullable().optional().default(null),
    /** Universidad que expidió la titulación. */
    degreeUniversity: nullableText(255).optional().default(null),
    socialSecurityRegime: z.enum(SOCIAL_SECURITY_REGIMES).nullable().optional().default(null),
    /** Sin separadores; en el Régimen General se comprueban los dígitos de control. */
    socialSecurityNumber: nullableText(30)
      .transform((value) => value && normalizeSocialSecurityNumber(value))
      .optional()
      .default(null),
    iban: nullableFormat(ibanSchema).optional().default(null),
    bankName: nullableText(150).optional().default(null),
    bankBranchAddress: nullableText(255).optional().default(null),
    bankBranchCity: nullableText(100).optional().default(null),
    bankBranchProvince: nullableText(100).optional().default(null),
    bankBranchPostalCode: nullableFormat(z.string().regex(/^\d{5}$/, 'Código postal de 5 dígitos'))
      .optional()
      .default(null),
    tax: taxDataSchema.optional().default(EMPTY_TAX_DATA),
    familyMembers: z
      .array(familyMemberSchema)
      .max(MAX_FAMILY_MEMBERS, `Máximo ${MAX_FAMILY_MEMBERS} familiares`)
      .optional()
      .default([]),
  })
  // Comprobaciones entre campos: `when` hace que se ejecuten aunque otros campos tengan errores,
  // para mostrarlos todos a la vez.
  .refine(
    (profile) =>
      profile.socialSecurityRegime !== 'general' ||
      typeof profile.socialSecurityNumber !== 'string' ||
      isValidSocialSecurityNumber(profile.socialSecurityNumber),
    {
      path: ['socialSecurityNumber'],
      message: 'Nº de afiliación no válido: 12 dígitos (provincia, número y control)',
      when: () => true,
    },
  )
  .refine(
    (profile) =>
      profile.tax?.familySituation !== 'dependent_spouse' || Boolean(profile.tax.spouseNif),
    {
      path: ['tax', 'spouseNif'],
      message: 'Indica el NIF del cónyuge (situación 2)',
      when: () => true,
    },
  );

export type ProfileInput = z.input<typeof profileInputSchema>;
export type ProfileData = z.output<typeof profileInputSchema>;

/** Perfil sin ningún dato. */
export const EMPTY_PROFILE_DATA: ProfileData = {
  lastNames: null,
  firstName: null,
  dni: null,
  birthDate: null,
  address: null,
  postalCode: null,
  city: null,
  province: null,
  email: null,
  phone: null,
  degree: null,
  department: null,
  idDocumentId: null,
  degreeVerifications: [],
  landline: null,
  nationality: null,
  citizenship: null,
  passport: null,
  idIssuePlace: null,
  idIssueDate: null,
  birthPlace: null,
  birthProvince: null,
  maritalStatus: null,
  degreeUniversity: null,
  socialSecurityRegime: null,
  socialSecurityNumber: null,
  iban: null,
  bankName: null,
  bankBranchAddress: null,
  bankBranchCity: null,
  bankBranchProvince: null,
  bankBranchPostalCode: null,
  tax: EMPTY_TAX_DATA,
  familyMembers: [],
};

export interface DegreeVerificationDto {
  id: string;
  degreeName: string;
  code: string;
}

export interface FamilyMemberDto extends FamilyMemberData {
  id: string;
}

export interface ProfileDto extends Omit<ProfileData, 'degreeVerifications' | 'familyMembers'> {
  degreeVerifications: DegreeVerificationDto[];
  familyMembers: FamilyMemberDto[];
  updatedAt: string | null;
}

/** Campos del perfil que exige el Anexo III (y la copia del DNI, bloque 2 del expediente). */
export const PROFILE_REQUIRED_FIELDS = {
  lastNames: 'Apellidos',
  firstName: 'Nombre',
  dni: 'DNI/NIE',
  birthDate: 'Fecha de nacimiento',
  address: 'Domicilio',
  postalCode: 'Código postal',
  city: 'Localidad',
  province: 'Provincia',
  email: 'Correo electrónico',
  phone: 'Teléfono',
  degree: 'Titulación',
  idDocumentId: 'Copia del DNI',
} as const satisfies Partial<Record<keyof ProfileData, string>>;

/** Etiquetas de los campos obligatorios que faltan. */
export function missingProfileFields(
  profile: Pick<ProfileData, keyof typeof PROFILE_REQUIRED_FIELDS>,
) {
  return (Object.keys(PROFILE_REQUIRED_FIELDS) as (keyof typeof PROFILE_REQUIRED_FIELDS)[])
    .filter((field) => profile[field] === null)
    .map((field) => PROFILE_REQUIRED_FIELDS[field]);
}

/**
 * Campos del perfil que rellenan los impresos de contratación (solicitud de formalización,
 * declaración jurada, datos administrativos y Modelo 145).
 */
export const CONTRACT_PROFILE_FIELDS = {
  lastNames: 'Apellidos',
  firstName: 'Nombre',
  dni: 'DNI/NIE',
  birthDate: 'Fecha de nacimiento',
  birthPlace: 'Lugar de nacimiento',
  birthProvince: 'Provincia de nacimiento',
  nationality: 'Nacionalidad',
  citizenship: 'Tipo de nacionalidad',
  idIssuePlace: 'Lugar de expedición del DNI',
  idIssueDate: 'Fecha de expedición del DNI',
  maritalStatus: 'Estado civil',
  address: 'Domicilio',
  postalCode: 'Código postal',
  city: 'Localidad',
  province: 'Provincia',
  email: 'Correo electrónico',
  phone: 'Teléfono',
  degree: 'Titulación',
  degreeUniversity: 'Universidad de la titulación',
  socialSecurityRegime: 'Régimen de la Seguridad Social',
  socialSecurityNumber: 'Nº de afiliación a la Seguridad Social',
  iban: 'IBAN',
  bankName: 'Entidad bancaria',
} as const satisfies Partial<Record<keyof ProfileData, string>>;

/** Etiquetas de los campos que faltan para los impresos de contratación. */
export function missingContractProfileFields(
  profile: Pick<ProfileData, keyof typeof CONTRACT_PROFILE_FIELDS | 'tax'>,
): string[] {
  const missing: string[] = (
    Object.keys(CONTRACT_PROFILE_FIELDS) as (keyof typeof CONTRACT_PROFILE_FIELDS)[]
  )
    .filter((field) => profile[field] === null)
    .map((field) => CONTRACT_PROFILE_FIELDS[field]);
  if (profile.tax.familySituation === null) missing.push('Situación familiar (Modelo 145)');
  return missing;
}

/** Edad cumplida en una fecha (ISO). */
export function ageOn(birthDate: string, date: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/**
 * Descendientes que se declaran en el Modelo 145: hijos que conviven con usted y que son menores de
 * 25 años a 31 de diciembre, o tienen discapacidad.
 */
export function irpfDescendants<T extends FamilyMemberData>(members: T[], year: number): T[] {
  return members.filter(
    (member) =>
      member.relationship === 'child' &&
      member.livesWithYou &&
      (member.disability !== 'none' ||
        member.birthDate === null ||
        ageOn(member.birthDate, `${year}-12-31`) < 25),
  );
}

/**
 * Ascendientes que se declaran en el Modelo 145: conviven con usted y son mayores de 65 años a 31 de
 * diciembre, o tienen discapacidad.
 */
export function irpfAscendants<T extends FamilyMemberData>(members: T[], year: number): T[] {
  return members.filter(
    (member) =>
      member.relationship === 'ascendant' &&
      member.livesWithYou &&
      (member.disability !== 'none' ||
        member.birthDate === null ||
        ageOn(member.birthDate, `${year}-12-31`) >= 65),
  );
}
