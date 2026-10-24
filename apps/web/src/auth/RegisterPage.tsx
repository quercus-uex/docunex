import {
  formatEmailDomains,
  isEmailDomainAllowed,
  PASSWORD_MIN_LENGTH,
  registerSchema,
} from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Anchor, Button, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { IconMailCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate } from 'react-router';
import { applyServerErrors } from '../api/validation';
import { useProviders, useRegister } from './api';
import { AuthCard, BackToLogin } from './AuthCard';
import { CheckYourEmail } from './CheckYourEmail';
import { useSession } from './session';

export function RegisterPage() {
  const { data: user } = useSession();
  const { data: providers } = useProviders();
  const registration = useRegister();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '' },
  });

  if (user) return <Navigate to="/" replace />;

  const domains = providers?.allowedEmailDomains ?? [];
  const domainHint = domains.length > 0 ? formatEmailDomains(domains) : null;

  if (sentTo) {
    return (
      <CheckYourEmail
        email={sentTo}
        text="te hemos enviado un enlace para confirmarlo y terminar de crear la cuenta (te pediremos la contraseña que acabas de elegir). Vale 24 horas."
      />
    );
  }

  return (
    <AuthCard title="Crear cuenta" subtitle="Para el personal de la Universidad de Extremadura">
      <form
        onSubmit={handleSubmit((values) => {
          if (domains.length > 0 && !isEmailDomainAllowed(values.email, domains)) {
            setError('email', { message: `Usa tu correo de la UEx (${domainHint})` });
            return;
          }
          registration.mutate(values, {
            onSuccess: () => setSentTo(values.email),
            onError: (error) => applyServerErrors(error, setError),
          });
        })}
        noValidate
      >
        <Stack gap="lg">
          {providers?.sso && (
            <Alert variant="light" icon={<IconMailCheck size={20} />}>
              No necesitas crear una cuenta para entrar con tu cuenta de la UEx.{' '}
              <Anchor href={providers.sso.url}>{providers.sso.label}</Anchor>
            </Alert>
          )}
          {registration.error && !Object.keys(errors).length && (
            <Alert color="red" variant="light">
              {registration.error.message}
            </Alert>
          )}
          <TextInput
            label="Correo de la UEx"
            description={domainHint ? `Termina en ${domainHint}` : undefined}
            type="email"
            autoComplete="username"
            autoFocus
            error={errors.email?.message}
            {...register('email')}
          />
          <PasswordInput
            label="Contraseña"
            description={`Al menos ${PASSWORD_MIN_LENGTH} caracteres. Mejor una frase que puedas recordar.`}
            autoComplete="new-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <Button type="submit" size="lg" loading={registration.isPending} fullWidth>
            Crear cuenta
          </Button>
          <Text size="sm" c="dimmed" ta="center">
            Al crearla aceptas que DocUNEx guarde tus datos para preparar tus trámites, como se
            explica en el{' '}
            <Anchor component={Link} to="/privacidad" inherit>
              aviso de privacidad
            </Anchor>
            .
          </Text>
          <BackToLogin label="Ya tengo cuenta" />
        </Stack>
      </form>
    </AuthCard>
  );
}
