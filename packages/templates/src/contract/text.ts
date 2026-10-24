import type { ContractApplicant } from './models.js';

/** Hueco de puntos de los impresos ("……………"). */
export const dots = (count: number) => '…'.repeat(count);

/** El documento de identidad que se imprime: el DNI/NIE o, si no hay, el pasaporte. */
export const identityDocument = (applicant: ContractApplicant) =>
  applicant.dni ?? applicant.passport;
