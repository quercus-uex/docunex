import type { ProfileInput } from '@docunex/shared';
import { Paper, Stack, Text, Title } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import type { ReactNode } from 'react';
import { Controller, useFormContext } from 'react-hook-form';

/** Fecha del perfil con el selector de Mantine. */
export function DateField({
  name,
  label,
  description,
}: {
  name:
    | 'birthDate'
    | 'idIssueDate'
    | 'tax.mobilityDate'
    | `familyMembers.${number}.birthDate`
    | `familyMembers.${number}.adoptionDate`;
  label: string;
  description?: string;
}) {
  const { control } = useFormContext<ProfileInput>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <DateInput
          label={label}
          description={description}
          valueFormat="DD/MM/YYYY"
          clearable
          value={field.value ?? null}
          onChange={field.onChange}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}

export function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Paper withBorder p="lg">
      <Stack gap="md">
        <div>
          <Title order={3} fz="h4">
            {title}
          </Title>
          {description && (
            <Text size="sm" c="dimmed">
              {description}
            </Text>
          )}
        </div>
        {children}
      </Stack>
    </Paper>
  );
}
