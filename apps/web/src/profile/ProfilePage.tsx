import {
  MAX_DEGREE_VERIFICATIONS,
  type ProfileDto,
  type ProfileInput,
  profileInputSchema,
} from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Collapse,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconAlertCircle,
  IconBuildingBank,
  IconCircleCheck,
  IconEye,
  IconPlus,
  IconReceiptTax,
  IconSchool,
  IconTrash,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import { lazy, type ReactNode, useState } from 'react';
import {
  type FieldErrors,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
} from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { applyServerErrors } from '../api/validation';
import { PreviewDrawer } from '../previews/PreviewDrawer';
import { useProfile, useUpdateProfile } from './api';
import { FamilyFields } from './FamilyFields';
import { Section } from './fields';
import { PROFILE_TAB_PARAMS, PROFILE_TABS, type ProfileTab, toFormValues } from './form';
import { missingProfileKeys, pendingByTab, PROFILE_FIELD_LABELS } from './missing';
import { PayrollFields } from './PayrollFields';
import { ProfileField } from './ProfileField';
import { TaxFields } from './TaxFields';

const AnnexPreview = lazy(() => import('../previews/AnnexPreview'));

const TAB_LABELS: Record<ProfileTab, { label: string; icon: ReactNode }> = {
  personal: { label: 'Datos personales', icon: <IconUser size={18} /> },
  degree: { label: 'Titulación', icon: <IconSchool size={18} /> },
  family: { label: 'Familia', icon: <IconUsers size={18} /> },
  payroll: { label: 'Seguridad Social y banco', icon: <IconBuildingBank size={18} /> },
  tax: { label: 'IRPF (Modelo 145)', icon: <IconReceiptTax size={18} /> },
};

const TAB_PARAMS = PROFILE_TAB_PARAMS;

export function ProfilePage() {
  const { data: profile, isPending, error } = useProfile();

  if (isPending) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  if (error) {
    return (
      <Alert color="red" title="No se pudo cargar el perfil">
        {error.message}
      </Alert>
    );
  }
  return <ProfileForm profile={profile} />;
}

function tabHasErrors(errors: FieldErrors<ProfileInput>, tab: ProfileTab): boolean {
  return PROFILE_TABS[tab].some((field) => errors[field] !== undefined);
}

function ProfileForm({ profile }: { profile: ProfileDto }) {
  const update = useUpdateProfile();
  const form = useForm({
    resolver: zodResolver(profileInputSchema),
    defaultValues: toFormValues(profile),
  });
  const {
    handleSubmit,
    reset,
    setError,
    getValues,
    formState: { errors, isDirty },
  } = form;
  const [params, setParams] = useSearchParams();
  const tab =
    (Object.keys(TAB_PARAMS) as ProfileTab[]).find(
      (key) => TAB_PARAMS[key] === params.get('seccion'),
    ) ?? 'personal';
  const pending = pendingByTab(profile);
  // Valores del formulario al abrir la vista previa (aunque no estén guardados).
  const [preview, setPreview] = useState<ProfileInput | null>(null);

  const submit = handleSubmit(
    (input) =>
      update.mutate(input, {
        onSuccess: (saved) => {
          reset(toFormValues(saved));
          notifications.show({ color: 'green', message: 'Perfil guardado' });
        },
        onError: (error) => {
          if (!applyServerErrors(error, setError)) {
            notifications.show({
              color: 'red',
              title: 'No se pudo guardar',
              message: error.message,
            });
          }
        },
      }),
    (invalid) => {
      // Lleva a la primera pestaña con errores.
      const first = (Object.keys(PROFILE_TABS) as ProfileTab[]).find((key) =>
        tabHasErrors(invalid, key),
      );
      if (first) setParams({ seccion: TAB_PARAMS[first] }, { replace: true });
      notifications.show({ color: 'red', message: 'Revisa los campos marcados en rojo' });
    },
  );

  return (
    <FormProvider {...form}>
      <form onSubmit={submit} noValidate>
        <Stack>
          <Group justify="space-between" align="flex-end">
            <Stack gap={4}>
              <Title order={2}>Perfil</Title>
              <Text c="dimmed" maw={760}>
                Estos datos rellenan los impresos de todos tus trámites. Se escriben una vez y
                puedes guardarlos a medias.
              </Text>
            </Stack>
            <Button
              variant="default"
              leftSection={<IconEye size={16} />}
              onClick={() => setPreview(getValues())}
            >
              Vista previa del Anexo III
            </Button>
          </Group>

          <ProfileProgress profile={profile} />

          <Tabs
            value={tab}
            onChange={(value) =>
              value && setParams({ seccion: TAB_PARAMS[value as ProfileTab] }, { replace: true })
            }
            keepMounted
          >
            <Tabs.List>
              {(Object.keys(TAB_LABELS) as ProfileTab[]).map((key) => (
                <Tabs.Tab
                  key={key}
                  value={key}
                  leftSection={TAB_LABELS[key].icon}
                  rightSection={
                    <TabStatus errors={tabHasErrors(errors, key)} pending={pending[key].length} />
                  }
                >
                  {TAB_LABELS[key].label}
                </Tabs.Tab>
              ))}
            </Tabs.List>
            <Tabs.Panel value="personal" pt="lg">
              <PersonalFields />
            </Tabs.Panel>
            <Tabs.Panel value="degree" pt="lg">
              <DegreeFields />
            </Tabs.Panel>
            <Tabs.Panel value="family" pt="lg">
              <FamilyFields onSave={() => void submit()} />
            </Tabs.Panel>
            <Tabs.Panel value="payroll" pt="lg">
              <PayrollFields />
            </Tabs.Panel>
            <Tabs.Panel value="tax" pt="lg">
              <TaxFields />
            </Tabs.Panel>
          </Tabs>

          {/* Barra de guardado: aparece en cuanto hay cambios y se queda a la vista al final. */}
          {isDirty && (
            <Paper
              withBorder
              p="sm"
              shadow="md"
              style={{ position: 'sticky', bottom: 'var(--mantine-spacing-sm)', zIndex: 10 }}
            >
              <Group justify="space-between" gap="sm">
                <Text size="sm" fw={600}>
                  Tienes cambios sin guardar
                </Text>
                <Button type="submit" loading={update.isPending}>
                  Guardar
                </Button>
              </Group>
            </Paper>
          )}
        </Stack>
        <PreviewDrawer
          opened={preview !== null}
          onClose={() => setPreview(null)}
          title="Vista previa del Anexo III"
        >
          {preview && <AnnexPreview values={preview} />}
        </PreviewDrawer>
      </form>
    </FormProvider>
  );
}

/** Marca de cada pestaña: errores de validación o datos pendientes. */
function TabStatus({ errors, pending }: { errors: boolean; pending: number }) {
  if (errors) {
    return (
      <Badge color="red" size="sm" variant="filled" aria-label="Con errores">
        !
      </Badge>
    );
  }
  if (pending === 0) return null;
  return (
    <Badge
      color="yellow"
      size="sm"
      variant="light"
      aria-label={pending === 1 ? '1 dato pendiente' : `${pending} datos pendientes`}
    >
      {pending}
    </Badge>
  );
}

/** Resumen de lo que falta para cada trámite, con el detalle plegado. */
function ProfileProgress({ profile }: { profile: ProfileDto }) {
  const [opened, setOpened] = useState(false);
  const pci = missingProfileKeys(profile, 'pci_application');
  const contract = missingProfileKeys(profile, 'contract_formalization');
  if (pci.length === 0 && contract.length === 0) {
    return (
      <Group gap="xs" wrap="nowrap">
        <IconCircleCheck size={20} color="var(--mantine-color-green-filled)" aria-hidden />
        <Text size="sm">Tu perfil tiene todos los datos que piden los trámites.</Text>
      </Group>
    );
  }
  const count = (n: number) => (n === 1 ? '1 dato' : `${n} datos`);
  return (
    <Paper withBorder p="sm" bg="var(--mantine-color-yellow-light)">
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <IconAlertCircle
          size={20}
          color="var(--mantine-color-yellow-light-color)"
          style={{ flexShrink: 0, marginTop: 2 }}
          aria-hidden
        />
        <Stack gap={4} style={{ flex: 1 }}>
          <Text size="sm">
            {pci.length > 0 && <>Para una solicitud de plaza faltan {count(pci.length)}. </>}
            {contract.length > 0 && (
              <>Para formalizar un contrato faltan {count(contract.length)}. </>
            )}
            Las pestañas con número los tienen pendientes.{' '}
            <Anchor component="button" type="button" size="sm" onClick={() => setOpened((o) => !o)}>
              {opened ? 'Ocultar' : 'Ver cuáles'}
            </Anchor>
          </Text>
          <Collapse expanded={opened}>
            <Stack gap={2} pt={4}>
              {pci.length > 0 && (
                <Text size="sm">
                  <strong>Solicitud de plaza:</strong>{' '}
                  {pci.map((key) => PROFILE_FIELD_LABELS[key]).join(', ')}.
                </Text>
              )}
              {contract.length > 0 && (
                <Text size="sm">
                  <strong>Contratación:</strong>{' '}
                  {contract.map((key) => PROFILE_FIELD_LABELS[key]).join(', ')}.
                </Text>
              )}
            </Stack>
          </Collapse>
        </Stack>
      </Group>
    </Paper>
  );
}

function PersonalFields() {
  const { control } = useFormContext<ProfileInput>();
  const citizenship = useWatch({ control, name: 'citizenship' });
  return (
    <SimpleGrid cols={{ base: 1, xl: 2 }}>
      <Section title="Identificación">
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <ProfileField name="firstName" />
          <ProfileField name="lastNames" />
          <ProfileField name="dni" />
          <ProfileField name="birthDate" />
        </SimpleGrid>
      </Section>
      <Section title="Contacto">
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <ProfileField name="email" />
          <ProfileField name="phone" />
          <ProfileField name="landline" />
        </SimpleGrid>
      </Section>
      <Section title="Domicilio">
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <ProfileField name="address" />
          <ProfileField name="postalCode" />
          <ProfileField name="city" />
          <ProfileField name="province" />
        </SimpleGrid>
      </Section>
      <Section title="Nacimiento y nacionalidad" description="Para los impresos de contratación.">
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <ProfileField name="birthPlace" />
          <ProfileField name="birthProvince" />
          <ProfileField name="nationality" />
          <ProfileField name="maritalStatus" />
          <ProfileField name="citizenship" />
          {citizenship && citizenship !== 'spanish' && <ProfileField name="passport" />}
        </SimpleGrid>
      </Section>
      <Section
        title="Documento de identidad"
        description="La copia que se adjunta y los datos de expedición que pide la declaración jurada."
      >
        <ProfileField name="idDocumentId" />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <ProfileField name="idIssuePlace" />
          <ProfileField name="idIssueDate" />
        </SimpleGrid>
      </Section>
    </SimpleGrid>
  );
}

function DegreeFields() {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<ProfileInput>();
  const verifications = useFieldArray({ control, name: 'degreeVerifications' });
  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, xl: 2 }}>
        <Section title="Titulación">
          <ProfileField name="degree" />
          <ProfileField name="degreeUniversity" />
        </Section>
        <Section
          title="Departamento"
          description="Al buscar plazas en la web de la UEx se muestran primero las de tu departamento."
        >
          <ProfileField name="department" />
        </Section>
      </SimpleGrid>

      <Section
        title="Verificación de títulos"
        description="Opcional. Código o URL de verificación de cada título universitario oficial: se imprimen como códigos QR en la portada del currículum y así no hace falta adjuntar la copia del título."
      >
        <Stack gap="sm">
          {verifications.fields.map((item, index) => (
            <Group key={item.id} align="flex-start" wrap="nowrap">
              <SimpleGrid cols={{ base: 1, sm: 2 }} style={{ flex: 1 }}>
                <TextInput
                  label="Titulación"
                  error={errors.degreeVerifications?.[index]?.degreeName?.message}
                  {...register(`degreeVerifications.${index}.degreeName`)}
                />
                <TextInput
                  label="Código o URL de verificación"
                  error={errors.degreeVerifications?.[index]?.code?.message}
                  {...register(`degreeVerifications.${index}.code`)}
                />
              </SimpleGrid>
              <ActionIcon
                variant="subtle"
                color="red"
                mt={30}
                aria-label="Quitar titulación"
                onClick={() => verifications.remove(index)}
              >
                <IconTrash size={18} />
              </ActionIcon>
            </Group>
          ))}
          <Group>
            <Button
              variant="light"
              leftSection={<IconPlus size={16} />}
              disabled={verifications.fields.length >= MAX_DEGREE_VERIFICATIONS}
              onClick={() => verifications.append({ degreeName: '', code: '' })}
            >
              Añadir verificación
            </Button>
          </Group>
        </Stack>
      </Section>
    </Stack>
  );
}
