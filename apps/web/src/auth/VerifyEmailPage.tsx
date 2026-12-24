import { VERIFY_WRONG_PASSWORD, verifyEmailSchema } from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Anchor, Button, PasswordInput, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconCircleCheck } from '@tabler/icons-react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../api/client';
import { useVerifyEmail } from './api';
import { AuthCard, BackToLogin } from './AuthCard';

const formSchema = verifyEmailSchema.pick({ password: true });

function isWrongPassword(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.body as { code?: string } | null)?.code === VERIFY_WRONG_PASSWORD
  );
}

/** Errores con los que se puede volver a probar en el mismo formulario. */
function canRetry(error: unknown): boolean {
  return isWrongPassword(error) || (error instanceof ApiError && error.status === 429);
}

/**
 * Destino del enlace de confirmación. No hace nada al cargar (los analizadores de correo abren los
 * enlaces): pide la contraseña elegida al registrarse y, con ella, confirma el correo y abre la
 * sesión. Así, quien registre un correo ajeno no se queda la cuenta cuando su titular abre el enlace.
 */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const verify = useVerifyEmail();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(formSchema), defaultValues: { password: '' } });

  if (verify.isSuccess) {
    return (
      <AuthCard title="Correo confirmado">
        <Stack gap="md" align="center" ta="center">
          <ThemeIcon size={48} radius="xl" color="green" variant="light" aria-hidden>
            <IconCircleCheck size={28} />
          </ThemeIcon>
          <Text>Tu cuenta está lista. Empieza por tu perfil: sus datos rellenan los impresos.</Text>
        </Stack>
        <Button component={Link} to="/" size="lg" fullWidth>
          Empezar
        </Button>
      </AuthCard>
    );
  }

  const wrongPassword = isWrongPassword(verify.error);
  if (!token || (verify.isError && !canRetry(verify.error))) {
    return (
      <AuthCard title="No se pudo confirmar el correo">
        <Text ta="center">
          {verify.error?.message ?? 'El enlace está incompleto.'} Para recibir otro, inicia sesión
          con tu correo y contraseña y pulsa «Enviarme otro enlace».
        </Text>
        <BackToLogin label="Ir a iniciar sesión" />
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Confirma tu correo">
      <form
        onSubmit={handleSubmit(({ password }) => verify.mutate({ token, password }))}
        noValidate
      >
        <Stack gap="lg">
          <Text>Escribe la contraseña que elegiste para terminar de crear tu cuenta.</Text>
          {verify.error && (
            <Alert color="red" variant="light">
              {wrongPassword ? (
                <>
                  Esa no es la contraseña que elegiste al crear la cuenta. ¿No la recuerdas?{' '}
                  <Anchor component={Link} to="/recuperar" inherit>
                    Restablece la contraseña
                  </Anchor>
                  : el enlace que te enviemos también confirma tu correo.
                </>
              ) : (
                verify.error.message
              )}
            </Alert>
          )}
          <PasswordInput
            label="Contraseña"
            autoComplete="current-password"
            autoFocus
            error={errors.password?.message}
            {...register('password')}
          />
          <Button type="submit" size="lg" loading={verify.isPending} fullWidth>
            Confirmar y entrar
          </Button>
          <BackToLogin />
        </Stack>
      </form>
    </AuthCard>
  );
}
