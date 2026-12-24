import {
  PROCEDURE_KIND_INFO,
  type ProcedureKind,
  type ProfileDto,
  type ProfileInput,
  profileInputSchema,
} from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Anchor,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCircleCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form';
import { Link } from 'react-router';
import { applyServerErrors } from '../api/validation';
import { useProfile, useUpdateProfile } from './api';
import { toFormValues } from './form';
import { missingProfileKeys, PROFILE_FIELD_GROUPS, type ProfileFieldKey } from './missing';
import { ProfileField } from './ProfileField';

/** Datos que ocupan todo el ancho del diálogo. */
const WIDE_FIELDS: ReadonlySet<ProfileFieldKey> = new Set([
  'idDocumentId',
  'familySituation',
  'citizenship',
]);

/** Campo del formulario del perfil en el que se guarda cada dato. */
function formField(key: ProfileFieldKey): keyof ProfileInput {
  return key === 'familySituation' ? 'tax' : key;
}

/**
 * Pide solo los datos del perfil que le faltan a un tipo de trámite y los guarda en el perfil (sirven
 * para todos los trámites). Las comprobaciones de los trámites se recalculan al guardar.
 */
export function MissingProfileFieldsModal({
  opened,
  onClose,
  kind,
}: {
  opened: boolean;
  onClose: () => void;
  kind: ProcedureKind;
}) {
  return (
    <Modal opened={opened} onClose={onClose} title="Completa tu perfil" size="xl">
      <ModalContent kind={kind} onClose={onClose} />
    </Modal>
  );
}

function ModalContent({ kind, onClose }: { kind: ProcedureKind; onClose: () => void }) {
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
  return <MissingFieldsForm profile={profile} kind={kind} onClose={onClose} />;
}

function MissingFieldsForm({
  profile,
  kind,
  onClose,
}: {
  profile: ProfileDto;
  kind: ProcedureKind;
  onClose: () => void;
}) {
  // Los datos que se piden se fijan al abrir: no desaparecen mientras se escriben.
  const [keys] = useState(() => missingProfileKeys(profile, kind));
  const update = useUpdateProfile();
  const form = useForm({
    resolver: zodResolver(profileInputSchema),
    defaultValues: toFormValues(profile),
  });
  const {
    handleSubmit,
    setError,
    formState: { errors },
  } = form;

  const shown = new Set<keyof ProfileInput>(keys.map(formField));
  if (keys.includes('citizenship')) shown.add('passport');
  // Errores en datos que no están a la vista (p. ej., un dato guardado que ya no es válido).
  const hiddenErrors = (Object.keys(errors) as (keyof ProfileInput)[]).filter(
    (field) => !shown.has(field),
  );

  const submit = handleSubmit((input) =>
    update.mutate(input, {
      onSuccess: () => {
        notifications.show({ color: 'green', message: 'Datos guardados en tu perfil' });
        onClose();
      },
      onError: (error) => {
        if (!applyServerErrors(error, setError)) {
          notifications.show({ color: 'red', title: 'No se pudo guardar', message: error.message });
        }
      },
    }),
  );

  if (keys.length === 0) {
    return (
      <Stack>
        <Group gap="sm" wrap="nowrap">
          <IconCircleCheck size={28} color="var(--mantine-color-green-filled)" aria-hidden />
          <Text>Tu perfil ya tiene todos los datos que necesita este trámite.</Text>
        </Group>
        <Group justify="flex-end">
          <Button onClick={onClose}>Cerrar</Button>
        </Group>
      </Stack>
    );
  }

  const groups = PROFILE_FIELD_GROUPS.map((group) => ({
    ...group,
    keys: group.keys.filter((key) => keys.includes(key)),
  })).filter((group) => group.keys.length > 0);

  return (
    <FormProvider {...form}>
      <form onSubmit={submit} noValidate>
        <Stack gap="lg">
          <Text>
            {keys.length === 1 ? 'Falta 1 dato' : `Faltan ${keys.length} datos`} para la{' '}
            {PROCEDURE_KIND_INFO[kind].label.toLowerCase()}. Se guardan en tu{' '}
            <Anchor component={Link} to="/perfil" onClick={onClose}>
              perfil
            </Anchor>{' '}
            y servirán para todos tus trámites. Puedes dejar alguno para más tarde.
          </Text>
          {groups.map((group) => (
            <Stack key={group.title} gap="xs">
              <Title order={3} fz="h5">
                {group.title}
              </Title>
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                {group.keys.map((key) => (
                  <div
                    key={key}
                    style={WIDE_FIELDS.has(key) ? { gridColumn: '1 / -1' } : undefined}
                  >
                    <ProfileField name={key} />
                  </div>
                ))}
                {group.keys.includes('citizenship') && !keys.includes('passport') && (
                  <PassportIfNeeded />
                )}
              </SimpleGrid>
            </Stack>
          ))}
          {hiddenErrors.length > 0 && (
            <Alert color="red" variant="light">
              Hay otros datos de tu perfil que no son válidos.{' '}
              <Anchor component={Link} to="/perfil" onClick={onClose}>
                Revísalos en el perfil
              </Anchor>
              .
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={update.isPending}>
              Guardar
            </Button>
          </Group>
        </Stack>
      </form>
    </FormProvider>
  );
}

/** Si al indicar la nacionalidad resulta que se pide el pasaporte, se pide también. */
function PassportIfNeeded() {
  const { control } = useFormContext<ProfileInput>();
  const citizenship = useWatch({ control, name: 'citizenship' });
  return citizenship === 'other' ? <ProfileField name="passport" /> : null;
}
