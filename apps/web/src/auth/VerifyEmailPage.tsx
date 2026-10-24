import { Button, Center, Loader, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconCircleCheck } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useVerifyEmail } from './api';
import { AuthCard, BackToLogin } from './AuthCard';

/** Destino del enlace de confirmación: confirma el correo y abre la sesión. */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const verify = useVerifyEmail();
  const { mutate } = verify;
  // El enlace es de un solo uso: no se envía dos veces (StrictMode monta dos veces en desarrollo).
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    mutate({ token });
  }, [token, mutate]);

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

  if (!token || verify.isError) {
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
    <AuthCard title="Confirmando tu correo…">
      <Center>
        <Loader />
      </Center>
    </AuthCard>
  );
}
