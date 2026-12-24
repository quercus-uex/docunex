import {
  type AccountDto,
  changePasswordSchema,
  deleteAccountSchema,
  PASSWORD_MIN_LENGTH,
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
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDownload, IconTrash } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { applyServerErrors } from '../api/validation';
import { ACCOUNT_EXPORT_URL, useAccount, useChangePassword, useDeleteAccount } from './api';

function Section({
  title,
  description,
  danger = false,
  children,
}: {
  title: string;
  description: ReactNode;
  danger?: boolean;
  children?: ReactNode;
}) {
  return (
    <Paper
      withBorder
      p="lg"
      style={danger ? { borderColor: 'var(--mantine-color-red-outline)' } : undefined}
    >
      <Stack gap="md">
        <div>
          <Title order={3} fz="h4">
            {title}
          </Title>
          <Text c="dimmed" mt={4}>
            {description}
          </Text>
        </div>
        {children}
      </Stack>
    </Paper>
  );
}

/** «Tu cuenta»: contraseña, descarga de los datos y borrado. */
export function AccountPage() {
  const { data: account, isPending, error } = useAccount();
  const [deleting, setDeleting] = useState(false);

  if (isPending) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  if (error) {
    return (
      <Alert color="red" title="No se pudo cargar la cuenta">
        {error.message}
      </Alert>
    );
  }

  return (
    <Stack maw={760}>
      <Stack gap={4}>
        <Title order={2}>Tu cuenta</Title>
        <Text c="dimmed">{account.email}</Text>
      </Stack>

      <Section
        title="Contraseña"
        description={
          account.hasPassword
            ? 'Al cambiarla se cierra la sesión en los demás dispositivos.'
            : 'Entras con tu cuenta de la UEx, así que no necesitas una contraseña en DocUNEx.'
        }
      >
        {account.hasPassword && <ChangePasswordForm />}
      </Section>

      <Section
        title="Tus datos"
        description="Descarga un ZIP con todo lo que DocUNEx guarda de ti: tus datos, los documentos que has subido y los ficheros generados de tus trámites."
      >
        <Group>
          <Button
            component="a"
            href={ACCOUNT_EXPORT_URL}
            download
            variant="default"
            leftSection={<IconDownload size={18} />}
          >
            Descargar mis datos
          </Button>
          <Anchor component={Link} to="/privacidad" size="sm">
            Cómo se tratan tus datos
          </Anchor>
        </Group>
      </Section>

      <Section
        title="Eliminar la cuenta"
        description="Se borran tu cuenta, tu perfil, tus documentos, méritos y trámites. No se puede deshacer."
        danger
      >
        <Group>
          <Button
            color="red"
            variant="outline"
            leftSection={<IconTrash size={18} />}
            onClick={() => setDeleting(true)}
          >
            Eliminar la cuenta…
          </Button>
        </Group>
      </Section>

      <DeleteAccountModal account={account} opened={deleting} onClose={() => setDeleting(false)} />
    </Stack>
  );
}

function ChangePasswordForm() {
  const change = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  return (
    <form
      onSubmit={handleSubmit((values) =>
        change.mutate(values, {
          onSuccess: () => {
            reset();
            notifications.show({ color: 'green', message: 'Contraseña cambiada' });
          },
          onError: (error) => {
            if (!applyServerErrors(error, setError)) {
              notifications.show({
                color: 'red',
                title: 'No se pudo cambiar',
                message: error.message,
              });
            }
          },
        }),
      )}
      noValidate
    >
      <Stack gap="md" maw={420}>
        <PasswordInput
          label="Contraseña actual"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <PasswordInput
          label="Contraseña nueva"
          description={`Al menos ${PASSWORD_MIN_LENGTH} caracteres.`}
          autoComplete="new-password"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <Group>
          <Button type="submit" loading={change.isPending}>
            Cambiar la contraseña
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function DeleteAccountModal({
  account,
  opened,
  onClose,
}: {
  account: AccountDto;
  opened: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const remove = useDeleteAccount();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(deleteAccountSchema),
    defaultValues: { confirmation: '' },
  });
  const close = () => {
    reset();
    remove.reset();
    onClose();
  };

  return (
    <Modal opened={opened} onClose={close} title="¿Eliminar tu cuenta?" size="lg">
      <form
        onSubmit={handleSubmit((values) =>
          remove.mutate(values, {
            onSuccess: () => {
              notifications.show({ message: 'Tu cuenta y todos tus datos se han eliminado.' });
              void navigate('/login', { replace: true });
            },
            onError: (error) => {
              if (!applyServerErrors(error, setError)) {
                notifications.show({
                  color: 'red',
                  title: 'No se pudo eliminar',
                  message: error.message,
                });
              }
            },
          }),
        )}
        noValidate
      >
        <Stack gap="md">
          <Text>
            Se borrarán para siempre tu perfil, tus documentos, tus méritos, tus trámites y los
            ficheros generados. No se puede deshacer.
          </Text>
          <Text>
            Si quieres conservar algo,{' '}
            <Anchor href={ACCOUNT_EXPORT_URL} download>
              descarga antes tus datos
            </Anchor>
            .
          </Text>
          {account.hasPassword ? (
            <PasswordInput
              label="Escribe tu contraseña para confirmar"
              autoComplete="current-password"
              data-autofocus
              error={errors.confirmation?.message}
              {...register('confirmation')}
            />
          ) : (
            <TextInput
              label={`Escribe tu correo (${account.email}) para confirmar`}
              autoComplete="off"
              data-autofocus
              error={errors.confirmation?.message}
              {...register('confirmation')}
            />
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" color="red" loading={remove.isPending}>
              Eliminar definitivamente
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
