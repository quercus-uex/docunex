import { Anchor, Center, Group, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconFileStack } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

/**
 * Marco de las páginas públicas (inicio de sesión, registro, recuperación, privacidad): una
 * tarjeta centrada con la marca arriba y, debajo, enlaces discretos.
 */
export function AuthCard({
  title,
  subtitle,
  children,
  width = 480,
  privacyLink = true,
}: {
  /** Título de la página; si no se da, la tarjeta muestra la marca como título. */
  title?: string;
  subtitle?: ReactNode;
  children: ReactNode;
  width?: number;
  /** Enlace al aviso de privacidad al pie (no en la propia página de privacidad). */
  privacyLink?: boolean;
}) {
  return (
    <Center mih="100vh" p="md" bg="var(--mantine-color-default-hover)" component="main">
      <Stack w="100%" maw={width} gap="sm">
        <Paper withBorder shadow="md" p={{ base: 'lg', xs: 40 }} radius="lg">
          <Stack gap="lg">
            <Stack gap="xs" align="center">
              <ThemeIcon size={56} radius="md" aria-hidden>
                <IconFileStack size={32} />
              </ThemeIcon>
              <Title order={1} ta="center">
                {title ?? 'DocUNEx'}
              </Title>
              {subtitle && (
                <Text c="dimmed" ta="center">
                  {subtitle}
                </Text>
              )}
            </Stack>
            {children}
          </Stack>
        </Paper>
        {privacyLink && (
          <Group justify="center" gap="lg">
            <Anchor component={Link} to="/privacidad" size="sm" c="dimmed">
              Privacidad
            </Anchor>
          </Group>
        )}
      </Stack>
    </Center>
  );
}

/** Enlace de vuelta al inicio de sesión, al pie de las páginas públicas. */
export function BackToLogin({ label = 'Volver a iniciar sesión' }: { label?: string }) {
  return (
    <Text ta="center" size="sm">
      <Anchor component={Link} to="/login">
        {label}
      </Anchor>
    </Text>
  );
}
