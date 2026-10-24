import { SimpleGrid, Stack, Text } from '@mantine/core';
import { Section } from './fields';
import { ProfileField } from './ProfileField';

/** Seguridad Social y datos bancarios para la nómina (impreso de datos administrativos). */
export function PayrollFields() {
  return (
    <SimpleGrid cols={{ base: 1, xl: 2 }}>
      <Section
        title="Seguridad Social"
        description="Adjunta también el documento en el que conste el nº de afiliación (se descarga en la sede electrónica de la Seguridad Social) o la tarjeta de MUFACE."
      >
        <Stack>
          <ProfileField name="socialSecurityRegime" />
          <ProfileField name="socialSecurityNumber" />
        </Stack>
      </Section>
      <Section title="Cuenta bancaria" description="Cuenta en la que cobrarás la nómina.">
        <Stack>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <ProfileField name="iban" />
            <ProfileField name="bankName" />
          </SimpleGrid>
          <Text size="sm" fw={600} mt="xs">
            Sucursal (opcional)
          </Text>
          <ProfileField name="bankBranchAddress" />
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <ProfileField name="bankBranchCity" />
            <ProfileField name="bankBranchProvince" />
            <ProfileField name="bankBranchPostalCode" />
          </SimpleGrid>
        </Stack>
      </Section>
    </SimpleGrid>
  );
}
