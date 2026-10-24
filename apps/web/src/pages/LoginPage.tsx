import { loginSchema } from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Anchor,
  Button,
  Divider,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconSchool } from '@tabler/icons-react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { isEmailNotVerified, useProviders, useResendVerification } from '../auth/api';
import { AuthCard } from '../auth/AuthCard';
import { useLogin, useSession } from '../auth/session';

/** Por qué no se pudo entrar con la cuenta de la UEx (`/login?sso=…`, lo pone la API). */
const SSO_ERRORS: Record<string, string> = {
  domain: 'Tu cuenta de la UEx no tiene un correo con el que se pueda usar DocUNEx.',
  email: 'La UEx no ha facilitado un correo confirmado para tu cuenta.',
  state: 'El inicio de sesión ha caducado. Vuelve a intentarlo.',
  provider: 'No se pudo entrar con la cuenta de la UEx. Vuelve a intentarlo o usa tu contraseña.',
  conflict:
    'Tu correo ya está vinculado en DocUNEx a otra cuenta de la UEx, así que no te hemos dejado entrar. Escribe a soporte para que lo revisen; mientras, puedes entrar con tu correo y contraseña si tienes una.',
};

export function LoginPage() {
  const { data: user } = useSession();
  const { data: providers } = useProviders();
  const location = useLocation();
  const [params] = useSearchParams();
  const login = useLogin();
  const resend = useResendVerification();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  if (user) {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from} replace />;
  }

  const ssoCode = params.get('sso') ?? '';
  const ssoError = SSO_ERRORS[ssoCode];
  const supportContact = ssoCode === 'conflict' ? providers?.supportContact : null;
  const unverified = isEmailNotVerified(login.error);

  return (
    <AuthCard subtitle="Trámites del personal investigador de la Universidad de Extremadura">
      {ssoError && (
        <Alert color="red" variant="light">
          {ssoError}
          {supportContact && (
            <>
              {' '}
              Soporte:{' '}
              <Anchor href={`mailto:${supportContact}`} inherit>
                {supportContact}
              </Anchor>
              .
            </>
          )}
        </Alert>
      )}
      {providers?.sso && (
        <>
          <Button
            component="a"
            href={providers.sso.url}
            size="lg"
            fullWidth
            leftSection={<IconSchool size={22} />}
          >
            {providers.sso.label}
          </Button>
          <Divider label="o con tu correo y contraseña" labelPosition="center" />
        </>
      )}
      <form
        onSubmit={handleSubmit((values) => {
          resend.reset();
          login.mutate(values);
        })}
        noValidate
      >
        <Stack gap="lg">
          {login.error &&
            (unverified ? (
              <Alert color="yellow" variant="light" title="Falta confirmar tu correo">
                <Stack gap="xs" align="flex-start">
                  <Text size="sm">
                    Abre el enlace que te enviamos al crear la cuenta. Si no lo encuentras, mira en
                    la carpeta de correo no deseado o pide otro.
                  </Text>
                  {resend.isSuccess ? (
                    <Text size="sm" fw={600}>
                      Te hemos enviado otro enlace.
                    </Text>
                  ) : (
                    <Button
                      variant="default"
                      size="sm"
                      loading={resend.isPending}
                      onClick={() => resend.mutate({ email: getValues('email') })}
                    >
                      Enviarme otro enlace
                    </Button>
                  )}
                  {resend.error && (
                    <Text size="sm" c="red">
                      {resend.error.message}
                    </Text>
                  )}
                </Stack>
              </Alert>
            ) : (
              <Alert color="red" variant="light">
                {login.error.message}
              </Alert>
            ))}
          <TextInput
            label="Correo electrónico"
            type="email"
            autoComplete="username"
            autoFocus={!providers?.sso}
            error={errors.email?.message}
            {...register('email')}
          />
          <Stack gap={6}>
            <PasswordInput
              label="Contraseña"
              autoComplete="current-password"
              error={errors.password?.message}
              {...register('password')}
            />
            <Group justify="flex-end">
              <Anchor component={Link} to="/recuperar" size="sm">
                ¿Has olvidado tu contraseña?
              </Anchor>
            </Group>
          </Stack>
          <Button
            type="submit"
            size="lg"
            variant={providers?.sso ? 'default' : 'filled'}
            loading={login.isPending}
            fullWidth
          >
            Iniciar sesión
          </Button>
          <Text ta="center" size="sm">
            ¿Aún no tienes cuenta?{' '}
            <Anchor component={Link} to="/registro">
              Crear cuenta
            </Anchor>
          </Text>
        </Stack>
      </form>
    </AuthCard>
  );
}
