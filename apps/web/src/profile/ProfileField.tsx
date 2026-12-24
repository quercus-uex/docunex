import {
  CITIZENSHIP_LABELS,
  CITIZENSHIPS,
  MARITAL_STATUS_LABELS,
  MARITAL_STATUSES,
  type ProfileInput,
  SOCIAL_SECURITY_REGIME_LABELS,
  SOCIAL_SECURITY_REGIMES,
} from '@docunex/shared';
import { Select, TextInput, type TextInputProps } from '@mantine/core';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { DetectedSuggestion } from './DetectedSuggestion';
import { DateField } from './fields';
import { IdDocumentField } from './IdDocumentField';
import type { ProfileFieldKey } from './missing';
import { FamilySituationField } from './TaxFields';

/** Campos de texto del perfil, con su etiqueta y ayuda. */
const TEXT_FIELDS = {
  lastNames: { label: 'Apellidos' },
  firstName: { label: 'Nombre' },
  dni: { label: 'DNI/NIE' },
  birthPlace: { label: 'Lugar de nacimiento' },
  birthProvince: {
    label: 'Provincia de nacimiento',
    description: 'O el país, si naciste fuera de España',
  },
  nationality: { label: 'Nacionalidad', placeholder: 'Española' },
  passport: { label: 'Nº de pasaporte' },
  idIssuePlace: { label: 'DNI expedido en', description: 'Para la declaración jurada' },
  email: { label: 'Correo electrónico', type: 'email' },
  phone: { label: 'Teléfono (móvil)', type: 'tel' },
  landline: { label: 'Teléfono fijo', type: 'tel' },
  address: { label: 'Domicilio', placeholder: 'Calle, número, piso' },
  postalCode: { label: 'Código postal', inputMode: 'numeric' },
  city: { label: 'Localidad' },
  province: { label: 'Provincia' },
  degree: {
    label: 'Titulación',
    description: 'Tal como quieres que aparezca en el Anexo III y en la declaración jurada.',
  },
  degreeUniversity: {
    label: 'Universidad que la expidió',
    placeholder: 'Universidad de Extremadura',
  },
  department: {
    label: 'Departamento de la UEx',
    placeholder: 'Ingeniería de Sistemas Informáticos y Telemáticos',
  },
  socialSecurityNumber: { label: 'Nº de afiliación' },
  iban: { label: 'IBAN', placeholder: 'ES00 0000 0000 0000 0000 0000' },
  bankName: { label: 'Entidad bancaria' },
  bankBranchAddress: { label: 'Dirección de la sucursal' },
  bankBranchCity: { label: 'Localidad de la sucursal' },
  bankBranchProvince: { label: 'Provincia de la sucursal' },
  bankBranchPostalCode: { label: 'Código postal de la sucursal', inputMode: 'numeric' },
} satisfies Record<
  string,
  Pick<TextInputProps, 'label' | 'description' | 'placeholder' | 'type'> & { inputMode?: 'numeric' }
>;

type TextFieldKey = keyof typeof TEXT_FIELDS;

export type ProfileFieldName = ProfileFieldKey | TextFieldKey;

function isTextField(name: ProfileFieldName): name is TextFieldKey {
  return name in TEXT_FIELDS;
}

/**
 * Un dato del perfil con su control: lo usan las pestañas del perfil y el diálogo que pide solo los
 * datos que le faltan a un trámite. Debe ir dentro de un `FormProvider` del perfil.
 */
export function ProfileField({ name }: { name: ProfileFieldName }) {
  if (isTextField(name)) return <ProfileTextField name={name} />;
  switch (name) {
    case 'birthDate':
      return <DateField name="birthDate" label="Fecha de nacimiento" />;
    case 'idIssueDate':
      return <DateField name="idIssueDate" label="Fecha de expedición del DNI" />;
    case 'citizenship':
      return (
        <EnumSelect
          name="citizenship"
          label="A efectos de la contratación"
          description="Decide qué documentos de identidad se piden"
          options={CITIZENSHIPS.map((value) => ({ value, label: CITIZENSHIP_LABELS[value] }))}
        />
      );
    case 'maritalStatus':
      return (
        <EnumSelect
          name="maritalStatus"
          label="Estado civil"
          options={MARITAL_STATUSES.map((value) => ({
            value,
            label: MARITAL_STATUS_LABELS[value],
          }))}
        />
      );
    case 'socialSecurityRegime':
      return (
        <EnumSelect
          name="socialSecurityRegime"
          label="Régimen"
          options={SOCIAL_SECURITY_REGIMES.map((value) => ({
            value,
            label: SOCIAL_SECURITY_REGIME_LABELS[value],
          }))}
        />
      );
    case 'idDocumentId':
      return <IdDocumentControl />;
    case 'familySituation':
      return <FamilySituationField />;
  }
}

function ProfileTextField({ name }: { name: TextFieldKey }) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<ProfileInput>();
  const regime = useWatch({ control, name: 'socialSecurityRegime' });
  const {
    inputMode,
    ...props
  }: (typeof TEXT_FIELDS)[TextFieldKey] & {
    inputMode?: 'numeric';
  } = TEXT_FIELDS[name];
  const description =
    name === 'socialSecurityNumber' && regime === 'general'
      ? '12 dígitos: provincia, número y dígitos de control (28/12345678/40)'
      : 'description' in props
        ? props.description
        : undefined;
  return (
    <div>
      <TextInput
        {...props}
        description={description}
        inputMode={inputMode}
        error={errors[name]?.message}
        {...register(name)}
      />
      {(name === 'dni' || name === 'socialSecurityNumber') && <DetectedSuggestion field={name} />}
    </div>
  );
}

function EnumSelect({
  name,
  label,
  description,
  options,
}: {
  name: 'citizenship' | 'maritalStatus' | 'socialSecurityRegime';
  label: string;
  description?: string;
  options: { value: string; label: string }[];
}) {
  const { control } = useFormContext<ProfileInput>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Select
          label={label}
          description={description}
          data={options}
          value={field.value ?? null}
          onChange={field.onChange}
          error={fieldState.error?.message}
          clearable
        />
      )}
    />
  );
}

function IdDocumentControl() {
  const { control } = useFormContext<ProfileInput>();
  return (
    <Controller
      control={control}
      name="idDocumentId"
      render={({ field, fieldState }) => (
        <IdDocumentField
          value={field.value}
          onChange={field.onChange}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}
