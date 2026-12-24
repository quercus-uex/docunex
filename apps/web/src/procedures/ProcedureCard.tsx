import { isProcedureLocked, PROCEDURE_KIND_INFO, type ProcedureDto } from '@docunex/shared';
import { Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { IconArrowRight } from '@tabler/icons-react';
import { Link } from 'react-router';
import { DeadlineBadge } from './DeadlineBadge';
import { ProcedureKindBadge } from './ProcedureKindBadge';
import { ProcedureStatusBadge } from './ProcedureStatusBadge';

/** Lo siguiente que hay que hacer en un trámite, según su estado. */
function nextAction(procedure: ProcedureDto): { text: string; action: string; to: string } {
  const base = `/tramites/${procedure.id}`;
  switch (procedure.status) {
    case 'draft':
      return procedure.latestPackage?.status === 'failed'
        ? {
            text: 'La generación encontró problemas: revísalos.',
            action: 'Revisar',
            to: base,
          }
        : {
            text: 'Completa los pasos y genera la documentación.',
            action: 'Continuar',
            to: base,
          };
    case 'generated':
      return {
        text: 'Documentación lista: fírmala y regístrala en RedSara.',
        action: 'Presentar',
        to: `${base}/registro`,
      };
    case 'registered':
      return {
        text: `Presentado${procedure.registryEntries.at(-1)?.number ? ` con el nº ${procedure.registryEntries.at(-1)?.number}` : ''}. Pendiente de resolución.`,
        action: 'Ver',
        to: `${base}/registro`,
      };
    case 'closed':
      return {
        text: `Cerrado${procedure.registryEntries.at(-1)?.number ? `: se presentó con el nº ${procedure.registryEntries.at(-1)?.number}` : ''}.`,
        action: 'Ver',
        to: base,
      };
  }
}

/** Tarjeta de un trámite con su estado, su plazo y lo siguiente que hay que hacer. */
export function ProcedureCard({ procedure }: { procedure: ProcedureDto }) {
  const next = nextAction(procedure);
  const pkg = procedure.latestPackage;
  return (
    <Paper withBorder p="md" style={{ display: 'flex', flexDirection: 'column' }}>
      <Stack gap={6} style={{ flex: 1 }}>
        <Group gap="xs">
          <ProcedureKindBadge kind={procedure.kind} />
          <ProcedureStatusBadge status={procedure.status} />
        </Group>
        <Anchor component={Link} to={`/tramites/${procedure.id}`} fw={600}>
          {PROCEDURE_KIND_INFO[procedure.kind].label} · {procedure.position.code}
        </Anchor>
        {procedure.position.title && (
          <Text size="sm" c="dimmed" lineClamp={2}>
            {procedure.position.title}
          </Text>
        )}
        {!isProcedureLocked(procedure.status) && <DeadlineBadge deadline={procedure.deadline} />}
        <Text size="sm" mt={4}>
          {next.text}
        </Text>
        {pkg && (
          <Text size="xs" c="dimmed">
            Versión {pkg.version} ·{' '}
            {pkg.status === 'done'
              ? pkg.files.length > 1
                ? `${pkg.files.length} ficheros`
                : `${pkg.pageCount} páginas`
              : pkg.status === 'failed'
                ? 'con errores'
                : 'generándose'}
          </Text>
        )}
      </Stack>
      <Button
        component={Link}
        to={next.to}
        variant="light"
        rightSection={<IconArrowRight size={16} />}
        mt="sm"
        style={{ alignSelf: 'flex-start' }}
      >
        {next.action}
      </Button>
    </Paper>
  );
}
