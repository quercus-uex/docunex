import { Button, Group, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowRight, IconCheck } from '@tabler/icons-react';
import { Link } from 'react-router';
import { useUpdatePreferences } from '../help/api';
import type { WelcomeStep } from './welcome';

/**
 * Bienvenida de Inicio para quien empieza: tres pasos que se marcan solos al hacerlos. Sustituye al
 * resumen mientras no hay trámites; "No volver a mostrar" se guarda en la cuenta.
 */
export function WelcomeCard({ steps }: { steps: WelcomeStep[] }) {
  const dismiss = useUpdatePreferences();
  const next = steps.findIndex((step) => !step.done);
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <Paper withBorder radius="lg" p={{ base: 'md', sm: 'xl' }}>
      <Stack gap="lg">
        <Stack gap={4}>
          <Title order={3}>Te damos la bienvenida</Title>
          <Text c="dimmed">
            Tres pasos para tener lista tu primera documentación
            {doneCount > 0 && ` · ${doneCount} de ${steps.length} hechos`}.
          </Text>
        </Stack>
        <Stack gap="sm" component="ol" p={0} m={0}>
          {steps.map((step, index) => {
            const current = index === next;
            return (
              <Paper
                key={step.title}
                component="li"
                withBorder={current}
                bg={current ? undefined : 'transparent'}
                radius="md"
                p="md"
                style={{ listStyle: 'none' }}
                aria-current={current ? 'step' : undefined}
              >
                <Group wrap="nowrap" align="flex-start" gap="md">
                  <ThemeIcon
                    size={36}
                    radius="xl"
                    variant={step.done ? 'filled' : current ? 'light' : 'default'}
                    color={step.done ? 'green' : undefined}
                    role="img"
                    aria-label={step.done ? 'Hecho' : `Paso ${index + 1}`}
                  >
                    {step.done ? (
                      <IconCheck size={20} />
                    ) : (
                      <Text fw={700} inherit>
                        {index + 1}
                      </Text>
                    )}
                  </ThemeIcon>
                  <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
                    <Text fw={700} fz="lg" c={step.done ? 'dimmed' : undefined}>
                      {step.title}
                    </Text>
                    {!step.done && (
                      <Text size="sm" c="dimmed">
                        {step.description}
                      </Text>
                    )}
                    {current && (
                      <Button
                        component={Link}
                        to={step.to}
                        rightSection={<IconArrowRight size={16} />}
                        mt={4}
                        style={{ alignSelf: 'flex-start' }}
                      >
                        {step.action}
                      </Button>
                    )}
                  </Stack>
                </Group>
              </Paper>
            );
          })}
        </Stack>
        <Group justify="flex-end">
          <Button
            variant="subtle"
            color="gray"
            size="sm"
            loading={dismiss.isPending}
            onClick={() =>
              dismiss.mutate(
                { welcomeDismissed: true },
                {
                  onError: (error) =>
                    notifications.show({
                      color: 'red',
                      title: 'No se pudo guardar',
                      message: error.message,
                    }),
                },
              )
            }
          >
            No volver a mostrar
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}
