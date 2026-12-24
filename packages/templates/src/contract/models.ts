import type {
  DisabilityDegree,
  FamilySituation,
  FormalizationCheck,
  OtherActivity,
} from '@docunex/shared';

/**
 * Modelos de los impresos de la formalización del contrato. Todos los campos pueden faltar en las
 * vistas previas: se imprime el hueco vacío. Las fechas van en ISO (`YYYY-MM-DD`).
 */

export interface ContractApplicant {
  lastNames: string | null;
  firstName: string | null;
  /** DNI o NIE. */
  dni: string | null;
  passport: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  /** Teléfono principal (móvil). */
  phone: string | null;
  landline: string | null;
  email: string | null;
  birthDate: string | null;
  birthPlace: string | null;
  birthProvince: string | null;
  /** Estado civil, ya en texto ("Soltero/a"). */
  maritalStatus: string | null;
  idIssuePlace: string | null;
  idIssueDate: string | null;
  degree: string | null;
  degreeUniversity: string | null;
}

export interface ContractPosition {
  /** Clave de la plaza: `IN123456`. */
  code: string | null;
  category: string | null;
  area: string | null;
  department: string | null;
  center: string | null;
}

/** Lugar y fecha de la firma: "Cáceres, a 22 de octubre de 2026". */
export interface SignaturePlace {
  place: string | null;
  date: string | null;
}

export interface FormalizationRequestModel extends SignaturePlace {
  applicant: ContractApplicant;
  position: ContractPosition;
  /** Casillas marcadas. */
  checked: FormalizationCheck[];
  /** Líneas de "Otros documentos (detallar)". */
  otherDocuments: string[];
}

export interface DegreeAuthorizationModel extends SignaturePlace {
  applicant: ContractApplicant;
}

/** Declaración jurada: se presenta sin fecha ni firma. */
export interface IncompatibilityDeclarationModel {
  applicant: ContractApplicant;
  position: ContractPosition;
  /** Otra actividad que se sigue desempeñando, o `null` (se marca la segunda opción). */
  otherActivity: OtherActivity | null;
}

export interface AdministrativeDataFamilyRow {
  /** "Apellidos, Nombre". */
  name: string;
  relationship: string;
  birthDate: string | null;
  dependent: boolean;
}

export interface AdministrativeDataModel extends SignaturePlace {
  applicant: ContractApplicant;
  position: ContractPosition;
  /** Cónyuge e hijos. */
  family: AdministrativeDataFamilyRow[];
  childrenCount: number;
  /** Régimen en texto ("Régimen General de la Seguridad Social"). */
  socialSecurityRegime: string | null;
  socialSecurityNumber: string | null;
  bank: {
    name: string | null;
    branchAddress: string | null;
    branchCity: string | null;
    branchProvince: string | null;
    branchPostalCode: string | null;
    /** IBAN normalizado, sin espacios. */
    iban: string | null;
  };
}

export interface Irpf145Descendant {
  birthYear: number | null;
  /** Año de adopción o acogimiento. */
  adoptionYear: number | null;
  disability: DisabilityDegree;
  reducedMobility: boolean;
  /** Convive únicamente con el perceptor ("cómputo por entero"). */
  exclusiveCustody: boolean;
}

export interface Irpf145Ascendant {
  birthYear: number | null;
  disability: DisabilityDegree;
  reducedMobility: boolean;
  /** Descendientes con los que convive, incluido el perceptor. */
  cohabitingDescendants: number | null;
}

export interface Irpf145Model extends SignaturePlace {
  nif: string | null;
  /** "Apellidos, Nombre". */
  name: string | null;
  birthYear: number | null;
  familySituation: FamilySituation | null;
  spouseNif: string | null;
  disability: DisabilityDegree;
  reducedMobility: boolean;
  geographicMobility: boolean;
  mobilityDate: string | null;
  descendants: Irpf145Descendant[];
  ascendants: Irpf145Ascendant[];
  /** €/año. */
  spousePension: number | null;
  childSupport: number | null;
  housingLoan: boolean;
}

/** Todos los impresos de un trámite de formalización. */
export interface ContractForms {
  formalizationRequest: FormalizationRequestModel;
  degreeAuthorization: DegreeAuthorizationModel;
  incompatibilityDeclaration: IncompatibilityDeclarationModel;
  administrativeData: AdministrativeDataModel;
  irpf145: Irpf145Model;
}
