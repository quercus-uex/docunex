import { PASSWORD_MIN_LENGTH, passwordSchema } from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Anchor, Button, PasswordInput, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { applyServerErrors } from '../api/validation';
import { useResetPassword } from './api';
import { AuthCard, BackToLogin } from './AuthCard';

const formSchema = z.object({ password: passwordSchema });

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const reset = useResetPassword();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(formSchema), defaultValues: { password: '' } });

  if (!token) {
    return (
      <AuthCard title="Enlace incompleto">
        <Text ta="center">
          Abre el enlace tal como llegó en el correo, o{' '}
          <Anchor component={Link} to="/recuperar">
            pide otro
          </Anchor>
          .
        </Text>
        <BackToLogin />
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Elige una contraseña nueva">
      <form
        onSubmit={handleSubmit(({ password }) =>
          reset.mutate(
            { token, password },
            {
              onSuccess: () => {
                notifications.show({
                  color: 'green',
                  message: 'Contraseña cambiada. Se han cerrado las demás sesiones.',
                });
                void navigate('/', { replace: true });
              },
              onError: (error) => applyServerErrors(error, setError),
            },
          ),
        )}
        noValidate
      >
        <Stack gap="lg">
          {reset.error && !errors.password && (
            <Alert color="red" variant="light">
              {reset.error.message}{' '}
              <Anchor component={Link} to="/recuperar" inherit>
                Pedir otro enlace
              </Anchor>
            </Alert>
          )}
          <PasswordInput
            label="Contraseña nueva"
            description={`Al menos ${PASSWORD_MIN_LENGTH} caracteres.`}
            autoComplete="new-password"
            autoFocus
            error={errors.password?.message}
            {...register('password')}
          />
          <Button type="submit" size="lg" loading={reset.isPending} fullWidth>
            Guardar y entrar
          </Button>
          <BackToLogin />
        </Stack>
      </form>
    </AuthCard>
  );
}
