import { emailOnlySchema } from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useForgotPassword } from './api';
import { AuthCard, BackToLogin } from './AuthCard';
import { CheckYourEmail } from './CheckYourEmail';

export function ForgotPasswordPage() {
  const forgot = useForgotPassword();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(emailOnlySchema), defaultValues: { email: '' } });

  if (sentTo) {
    return (
      <CheckYourEmail
        email={sentTo}
        text="te hemos enviado un enlace para elegir una contraseña nueva. Vale una hora."
      />
    );
  }

  return (
    <AuthCard
      title="Recuperar la contraseña"
      subtitle="Escribe tu correo y te enviaremos un enlace para elegir otra."
    >
      <form
        onSubmit={handleSubmit((values) =>
          forgot.mutate(values, { onSuccess: () => setSentTo(values.email) }),
        )}
        noValidate
      >
        <Stack gap="lg">
          {forgot.error && (
            <Alert color="red" variant="light">
              {forgot.error.message}
            </Alert>
          )}
          <TextInput
            label="Correo electrónico"
            type="email"
            autoComplete="username"
            autoFocus
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" size="lg" loading={forgot.isPending} fullWidth>
            Enviar el enlace
          </Button>
          <BackToLogin />
        </Stack>
      </form>
    </AuthCard>
  );
}
