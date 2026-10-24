import {
  type ContractData,
  type ContractSlotDocuments,
  type FamilyMemberData,
  formalizationChecklist,
  formatSocialSecurityNumber,
  irpfAscendants,
  irpfDescendants,
  MARITAL_STATUS_LABELS,
  type ProfileData,
  RELATIONSHIP_SHORT_LABELS,
  SOCIAL_SECURITY_REGIME_LABELS,
} from '@docunex/shared';
import { sortableName } from '../format.js';
import type { ContractApplicant, ContractForms, ContractPosition } from './models.js';

/** Lo que se necesita del perfil (el DTO de la API o los valores del formulario). */
export type ContractProfile = Omit<ProfileData, 'degreeVerifications' | 'familyMembers'> & {
  familyMembers: FamilyMemberData[];
};

export interface ContractFormsInput {
  profile: ContractProfile;
  position: {
    code: string | null;
    area: string | null;
    department: string | null;
    center: string | null;
  };
  data: ContractData;
  /** Fecha de los impresos. */
  date: string | null;
  /** Documentos aportados en cada hueco (para las casillas de la solicitud). */
  documents: ContractSlotDocuments;
}

const yearOf = (iso: string | null) => (iso ? Number(iso.slice(0, 4)) : null);

/** Construye los modelos de todos los impresos de la formalización del contrato. */
export function buildContractForms({
  profile,
  position: plaza,
  data,
  date,
  documents,
}: ContractFormsInput): ContractForms {
  const applicant: ContractApplicant = {
    lastNames: profile.lastNames,
    firstName: profile.firstName,
    dni: profile.dni,
    passport: profile.passport,
    address: profile.address,
    postalCode: profile.postalCode,
    city: profile.city,
    province: profile.province,
    phone: profile.phone,
    landline: profile.landline,
    email: profile.email,
    birthDate: profile.birthDate,
    birthPlace: profile.birthPlace,
    birthProvince: profile.birthProvince,
    maritalStatus: profile.maritalStatus && MARITAL_STATUS_LABELS[profile.maritalStatus],
    idIssuePlace: profile.idIssuePlace,
    idIssueDate: profile.idIssueDate,
    degree: profile.degree,
    degreeUniversity: profile.degreeUniversity,
  };
  const position: ContractPosition = {
    code: plaza.code,
    category: data.category,
    area: plaza.area,
    department: plaza.department,
    center: plaza.center,
  };
  const signature = { place: data.place, date };
  const members = profile.familyMembers;
  const year = yearOf(date) ?? new Date().getFullYear();
  const { checked, otherDocuments } = formalizationChecklist(
    {
      data,
      citizenship: profile.citizenship,
      hasSpouseOrChildren: members.some((member) => member.relationship !== 'ascendant'),
    },
    documents,
  );

  return {
    formalizationRequest: { applicant, position, checked, otherDocuments, ...signature },
    degreeAuthorization: { applicant, ...signature },
    incompatibilityDeclaration: { applicant, position, otherActivity: data.otherActivity },
    administrativeData: {
      applicant,
      position,
      family: members
        .filter((member) => member.relationship !== 'ascendant')
        .map((member) => ({
          name: sortableName(member),
          relationship: RELATIONSHIP_SHORT_LABELS[member.relationship],
          birthDate: member.birthDate,
          dependent: member.dependent,
        })),
      childrenCount: members.filter((member) => member.relationship === 'child').length,
      socialSecurityRegime:
        profile.socialSecurityRegime === 'other'
          ? SOCIAL_SECURITY_REGIME_LABELS.other
          : profile.socialSecurityRegime &&
            SOCIAL_SECURITY_REGIME_LABELS[profile.socialSecurityRegime],
      socialSecurityNumber:
        profile.socialSecurityNumber && profile.socialSecurityRegime === 'general'
          ? formatSocialSecurityNumber(profile.socialSecurityNumber)
          : profile.socialSecurityNumber,
      bank: {
        name: profile.bankName,
        branchAddress: profile.bankBranchAddress,
        branchCity: profile.bankBranchCity,
        branchProvince: profile.bankBranchProvince,
        branchPostalCode: profile.bankBranchPostalCode,
        iban: profile.iban,
      },
      ...signature,
    },
    irpf145: {
      nif: profile.dni,
      name: sortableName(profile) || null,
      birthYear: yearOf(profile.birthDate),
      familySituation: profile.tax.familySituation,
      spouseNif: profile.tax.familySituation === 'dependent_spouse' ? profile.tax.spouseNif : null,
      disability: profile.tax.disability,
      reducedMobility: profile.tax.reducedMobility,
      geographicMobility: profile.tax.geographicMobility,
      mobilityDate: profile.tax.geographicMobility ? profile.tax.mobilityDate : null,
      descendants: irpfDescendants(members, year).map((member) => ({
        birthYear: yearOf(member.birthDate),
        adoptionYear: yearOf(member.adoptionDate),
        disability: member.disability,
        reducedMobility: member.reducedMobility,
        exclusiveCustody: member.exclusiveCustody,
      })),
      ascendants: irpfAscendants(members, year).map((member) => ({
        birthYear: yearOf(member.birthDate),
        disability: member.disability,
        reducedMobility: member.reducedMobility,
        cohabitingDescendants: member.cohabitingDescendants,
      })),
      spousePension: profile.tax.spousePension,
      childSupport: profile.tax.childSupport,
      housingLoan: profile.tax.housingLoan,
      ...signature,
    },
  };
}
