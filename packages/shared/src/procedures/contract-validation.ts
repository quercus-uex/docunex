import {
  type FamilyMemberData,
  irpfAscendants,
  irpfDescendants,
  missingContractProfileFields,
  type ProfileData,
  CONTRACT_PROFILE_FIELDS,
} from '../profile.js';
import { MAX_PACKAGE_BYTES } from '../procedures.js';
import { REDSARA } from '../registry.js';
import {
  formatSocialSecurityNumber,
  isValidSocialSecurityNumber,
  normalizeSocialSecurityNumber,
} from '../social-security.js';
import {
  DOCUMENT_STATUS_MESSAGES,
  expiryWarning,
  idMismatchWarning,
  type ValidationDocument,
  type ValidationIssue,
  type ValidationResult,
} from '../validation.js';
import {
  CONTRACT_FORM_INFO,
  CONTRACT_SLOT_INFO,
  type ContractContext,
  type ContractData,
  type ContractSlot,
  contractRequirements,
  planContractFiles,
} from './contract.js';

/** Filas de familiares del impreso de datos administrativos; el resto va en una hoja anexa. */
export const ADMINISTRATIVE_DATA_FAMILY_ROWS = 4;
/** Filas de descendientes y de ascendientes del Modelo 145; el resto va en una hoja anexa. */
export const IRPF_DESCENDANT_ROWS = 4;
export const IRPF_ASCENDANT_ROWS = 2;

/** Lo que necesitan las reglas de la formalización del contrato. */
export interface ContractValidationInput {
  profile: Pick<
    ProfileData,
    keyof typeof CONTRACT_PROFILE_FIELDS | 'tax' | 'passport' | 'landline'
  > & { familyMembers: FamilyMemberData[] };
  position: {
    code: string;
    area: string | null;
    department: string | null;
    center: string | null;
  };
  date: string | null;
  deadline: string | null;
  data: ContractData;
  documents: Partial<Record<ContractSlot, ValidationDocument[]>>;
  /** Fecha de hoy (ISO), para avisar si el plazo ha terminado. */
  today: string;
}

/** Antigüedad máxima del informe de vida laboral respecto de la fecha del trámite. */
export const WORK_HISTORY_MAX_AGE_DAYS = 30;

/** Huecos cuyos documentos llevan el nº de la Seguridad Social o el DNI/NIE del titular. */
const SSN_SLOTS: readonly ContractSlot[] = ['social_security', 'work_history'];
const ID_SLOTS: readonly ContractSlot[] = ['identity', 'nie'];

/** Bytes estimados de los impresos generados que van en el primer fichero. */
const SIGNED_FORMS_BYTES = 900_000;
const UNSIGNED_FORMS_BYTES = 60_000;

const megabytes = (bytes: number) =>
  `${(bytes / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`;

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

export function contractContext(
  input: Pick<ContractValidationInput, 'data' | 'profile'>,
): ContractContext {
  return {
    data: input.data,
    citizenship: input.profile.citizenship,
    hasSpouseOrChildren: input.profile.familyMembers.some(
      (member) => member.relationship === 'spouse' || member.relationship === 'child',
    ),
  };
}

/**
 * Avisos sobre lo leído en un documento: vida laboral antigua, o un nº de la Seguridad Social o un
 * DNI/NIE que no coinciden con los del perfil.
 */
function documentDataWarnings(
  slot: ContractSlot,
  document: ValidationDocument,
  input: Pick<ContractValidationInput, 'profile' | 'date' | 'today'>,
): ValidationIssue[] {
  const warnings: ValidationIssue[] = [];
  const reference = input.date ?? input.today;
  if (
    slot === 'work_history' &&
    document.issuedAt &&
    daysBetween(document.issuedAt, reference) > WORK_HISTORY_MAX_AGE_DAYS
  ) {
    warnings.push({
      code: 'WORK_HISTORY_OUTDATED',
      message: `El informe de vida laboral "${document.name}" es del ${formatDate(document.issuedAt)}, más de ${WORK_HISTORY_MAX_AGE_DAYS} días antes de la fecha del trámite: descarga uno actualizado en la sede electrónica de la Seguridad Social.`,
      documentId: document.id,
    });
  }
  const detectedSsn = document.detected.socialSecurityNumber;
  const profileSsn = input.profile.socialSecurityNumber
    ? normalizeSocialSecurityNumber(input.profile.socialSecurityNumber)
    : null;
  if (
    SSN_SLOTS.includes(slot) &&
    detectedSsn &&
    profileSsn &&
    // Los números de las mutualidades no tienen el formato de la Seguridad Social.
    isValidSocialSecurityNumber(profileSsn) &&
    normalizeSocialSecurityNumber(detectedSsn) !== profileSsn
  ) {
    warnings.push({
      code: 'SSN_MISMATCH',
      message: `En "${document.name}" figura el nº de la Seguridad Social ${formatSocialSecurityNumber(detectedSsn)} y en tu perfil, ${formatSocialSecurityNumber(profileSsn)}: comprueba que el documento es tuyo o corrige el número del perfil.`,
      documentId: document.id,
    });
  }
  if (ID_SLOTS.includes(slot)) {
    const mismatch = idMismatchWarning(document, input.profile.dni);
    if (mismatch) warnings.push(mismatch);
  }
  const expiry = expiryWarning(document, input, slot);
  if (expiry) warnings.push(expiry);
  return warnings;
}

/** Reglas de la formalización del contrato: los errores impiden generar; los avisos, no. */
export function validateContractFormalization(input: ContractValidationInput): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const { profile, data } = input;
  const context = contractContext(input);

  const missing = missingContractProfileFields(profile);
  if (profile.citizenship === 'other' && !profile.passport) missing.push('Nº de pasaporte');
  if (missing.length > 0) {
    errors.push({
      code: 'PROFILE_INCOMPLETE',
      message: `Completa el perfil: falta ${missing.join(', ')}.`,
    });
  }
  if (!data.category) {
    errors.push({ code: 'CONTRACT_CATEGORY', message: 'Indica la categoría de la plaza.' });
  }
  if (!data.place) {
    errors.push({
      code: 'CONTRACT_PLACE',
      message: 'Indica la localidad en la que firmas los impresos (Badajoz o Cáceres).',
    });
  }
  if (!input.date) {
    errors.push({ code: 'PROCEDURE_DATE', message: 'Indica la fecha de los impresos.' });
  }
  const positionGaps = (
    [
      ['área de conocimiento', input.position.area],
      ['departamento', input.position.department],
      ['centro', input.position.center],
    ] as const
  ).flatMap(([label, value]) => (value ? [] : [label]));
  if (positionGaps.length > 0) {
    warnings.push({
      code: 'POSITION_INCOMPLETE',
      message: `La solicitud de formalización dejará en blanco ${positionGaps.join(', ')} de la plaza ${input.position.code}: complétalos en Plazas.`,
    });
  }
  if (input.deadline && input.deadline < input.today) {
    warnings.push({
      code: 'DEADLINE_PASSED',
      message: `El plazo para presentar la documentación terminó el ${formatDate(input.deadline)}.`,
    });
  }

  // Documentos de cada hueco.
  const requirements = contractRequirements(context);
  const slots = new Set<ContractSlot>();
  for (const requirement of requirements) {
    if (requirement.type !== 'document') continue;
    slots.add(requirement.slot);
    const documents = input.documents[requirement.slot] ?? [];
    const info = CONTRACT_SLOT_INFO[requirement.slot];
    if (requirement.required && documents.length === 0) {
      errors.push({
        code: 'SLOT_EMPTY',
        message: `Falta aportar: ${info.title}.`,
        slot: requirement.slot,
      });
    }
    for (const document of documents) {
      const problem = DOCUMENT_STATUS_MESSAGES[document.status];
      if (problem) {
        errors.push({
          code: 'DOCUMENT_NOT_READY',
          message: `El documento "${document.name}" ${problem}.`,
          documentId: document.id,
        });
      }
      warnings.push(...documentDataWarnings(requirement.slot, document, input));
      if (!info.original) continue;
      if (!document.originalIsPdf) {
        warnings.push({
          code: 'ORIGINAL_NOT_ELECTRONIC',
          message: `"${document.name}" (${info.title.toLowerCase()}) es una imagen: debe ser el documento electrónico original o una copia auténtica electrónica, no una foto ni un escaneo.`,
          documentId: document.id,
        });
      } else if (document.authenticity === 'none') {
        warnings.push({
          code: 'ORIGINAL_NOT_SIGNED',
          message: `"${document.name}" no lleva firma electrónica ni código de verificación (CSV): comprueba que es el documento electrónico original (o una copia auténtica) y no un escaneo de una copia en papel.`,
          documentId: document.id,
        });
      }
    }
  }
  const ignored = (Object.keys(input.documents) as ContractSlot[]).filter(
    (slot) => !slots.has(slot) && (input.documents[slot]?.length ?? 0) > 0,
  );
  if (ignored.length > 0) {
    warnings.push({
      code: 'SLOT_NOT_APPLICABLE',
      message: `Con tus circunstancias no hace falta aportar ${ignored.map((slot) => CONTRACT_SLOT_INFO[slot].title.toLowerCase()).join(', ')}: esos documentos no se incluirán.`,
    });
  }

  if (data.medicalStatus === 'appointment') {
    warnings.push({
      code: 'MEDICAL_PENDING',
      message:
        'Aportas el justificante de la cita previa: cuando tengas el informe médico de aptitud tendrás que presentarlo también.',
    });
  }
  if (
    data.degreeProof === 'uex_authorization' &&
    profile.degreeUniversity &&
    !/extremadura|\buex\b/i.test(profile.degreeUniversity)
  ) {
    warnings.push({
      code: 'DEGREE_NOT_UEX',
      message: `Autorizas la consulta del título en la UEx, pero en tu perfil la universidad de la titulación es "${profile.degreeUniversity}".`,
    });
  }

  // Familiares.
  const year = Number((input.date ?? input.today).slice(0, 4));
  const family = profile.familyMembers.filter((member) => member.relationship !== 'ascendant');
  const descendants = irpfDescendants(profile.familyMembers, year);
  const ascendants = irpfAscendants(profile.familyMembers, year);
  if (
    family.length > ADMINISTRATIVE_DATA_FAMILY_ROWS ||
    descendants.length > IRPF_DESCENDANT_ROWS ||
    ascendants.length > IRPF_ASCENDANT_ROWS
  ) {
    warnings.push({
      code: 'FAMILY_ANNEX',
      message:
        'Tienes más familiares de los que caben en los impresos: los que no caben se relacionan en una hoja anexa.',
    });
  }
  const withoutBirthDate = profile.familyMembers.filter((member) => !member.birthDate);
  if (withoutBirthDate.length > 0) {
    warnings.push({
      code: 'FAMILY_BIRTH_DATE',
      message: `Falta la fecha de nacimiento de ${withoutBirthDate.map((member) => member.firstName).join(', ')} (la piden los impresos).`,
    });
  }

  // Tamaño y número de ficheros.
  const byId = new Map(
    Object.values(input.documents)
      .flat()
      .map((document) => [document!.id, document!]),
  );
  const plan = planContractFiles(
    context,
    Object.fromEntries(
      Object.entries(input.documents).map(([slot, documents]) => [
        slot,
        (documents ?? []).map(({ id, name, originalIsPdf }) => ({ id, name, originalIsPdf })),
      ]),
    ),
  );
  for (const document of plan.merged.filter((merged) => byId.get(merged.id)?.originalIsPdf)) {
    warnings.push({
      code: 'ORIGINAL_MERGED',
      message: `RedSara admite ${REDSARA.maxFiles} ficheros por asiento: "${document.name}" se une al primer fichero y su firma electrónica dejará de poder verificarse (el CSV impreso sigue valiendo).`,
      documentId: document.id,
    });
  }
  const files = plan.files.map((file) => ({
    title: file.title,
    role: file.role,
    sizeEstimate: file.parts.reduce(
      (total, part) => {
        if (part.type === 'form') {
          return total + (CONTRACT_FORM_INFO[part.form].signed ? 0 : UNSIGNED_FORMS_BYTES);
        }
        const document = byId.get(part.documentId);
        if (!document) return total;
        return total + (file.role === 'original' ? document.originalSize : (document.pdfSize ?? 0));
      },
      file.role === 'signed' ? SIGNED_FORMS_BYTES : 0,
    ),
  }));
  for (const file of files) {
    if (file.sizeEstimate <= MAX_PACKAGE_BYTES) continue;
    if (file.role === 'original') {
      errors.push({
        code: 'ORIGINAL_TOO_BIG',
        message: `"${file.title}" ocupa ${megabytes(file.sizeEstimate)} y RedSara admite ${megabytes(MAX_PACKAGE_BYTES)} por fichero; al ser un original no se puede recomprimir sin invalidar su firma.`,
      });
    } else {
      warnings.push({
        code: 'SIZE_ESTIMATE_OVER_LIMIT',
        message: `"${file.title}" ocupará unos ${megabytes(file.sizeEstimate)} y RedSara admite ${megabytes(MAX_PACKAGE_BYTES)} por fichero. Al generarlo se recomprimirán las imágenes de los documentos más pesados.`,
      });
    }
  }
  const total = files.reduce(
    (sum, file) => sum + Math.min(file.sizeEstimate, MAX_PACKAGE_BYTES),
    0,
  );
  if (total > REDSARA.maxTotalBytes) {
    warnings.push({
      code: 'TOTAL_SIZE_OVER_LIMIT',
      message: `Entre todos los ficheros ocuparán unos ${megabytes(total)} y RedSara admite ${megabytes(REDSARA.maxTotalBytes)} por asiento: tendrás que presentar una parte en un segundo registro o aligerar los documentos.`,
    });
  }

  const largestDocuments = [...byId.values()]
    .map((document) => ({ id: document.id, name: document.name, size: document.pdfSize ?? 0 }))
    .sort((a, b) => b.size - a.size)
    .slice(0, 5);

  return { errors, warnings, sizeEstimate: total, largestDocuments, files };
}
