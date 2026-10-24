import type { ProfileInput } from '@docunex/shared';
import { AnnexIII, type Applicant } from '@docunex/templates';
import { useMemo } from 'react';
import { PdfFrame } from './PdfFrame';

function orNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

type AnnexValues = Pick<
  ProfileInput,
  | 'lastNames'
  | 'firstName'
  | 'dni'
  | 'birthDate'
  | 'address'
  | 'postalCode'
  | 'city'
  | 'province'
  | 'email'
  | 'phone'
  | 'degree'
>;

/**
 * Anexo III con los datos que hay en el formulario del perfil, aunque no estén guardados. Desde un
 * trámite se rellenan también la plaza y la fecha.
 */
export default function AnnexPreview({
  values,
  positionCode = null,
  resolutionDate = null,
  date = null,
}: {
  values: AnnexValues;
  positionCode?: string | null;
  resolutionDate?: string | null;
  date?: string | null;
}) {
  const document = useMemo(() => {
    const applicant: Applicant = {
      lastNames: orNull(values.lastNames),
      firstName: orNull(values.firstName),
      dni: orNull(values.dni)?.toUpperCase() ?? null,
      birthDate: values.birthDate,
      address: orNull(values.address),
      postalCode: orNull(values.postalCode),
      city: orNull(values.city),
      province: orNull(values.province),
      email: orNull(values.email),
      phone: orNull(values.phone),
      degree: orNull(values.degree),
    };
    return <AnnexIII model={{ applicant, positionCode, resolutionDate, date }} />;
  }, [values, positionCode, resolutionDate, date]);

  return <PdfFrame document={document} fileName="Anexo III.pdf" />;
}
