import { Stack, Text, ThemeIcon } from '@mantine/core';
import { IconMail } from '@tabler/icons-react';
import { AuthCard, BackToLogin } from './AuthCard';

/**
 * Pantalla tras pedir un enlace por correo. No dice si la cuenta existe. `text` sigue a «Si el
 * correo es correcto,» («te hemos enviado…»).
 */
export function CheckYourEmail({ email, text }: { email: string; text: string }) {
  return (
    <AuthCard title="Revisa tu correo">
      <Stack gap="md" align="center" ta="center">
        <ThemeIcon size={48} radius="xl" variant="light" aria-hidden>
          <IconMail size={26} />
        </ThemeIcon>
        <Text>
          Si <strong>{email}</strong> es correcto, {text}
        </Text>
        <Text size="sm" c="dimmed">
          ¿No llega en unos minutos? Mira en la carpeta de correo no deseado.
        </Text>
      </Stack>
      <BackToLogin />
    </AuthCard>
  );
}
