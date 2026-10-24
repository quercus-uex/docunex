import type { ProcedureDto, ValidationIssue } from '@docunex/shared';
import { Button, Group, Paper, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconAlertTriangle, IconX } from '@tabler/icons-react';
import { Link } from 'react-router';
import type { StepKey } from '../kinds';

type Fix = { label: string; to: string } | { label: string; onClick: () => void };

/** Lo que permite corregir cada problema sin salir del asistente (o el enlace a donde se corrige). */
export interface FixHandlers {
  procedure: ProcedureDto;
  goTo: (step: StepKey, focus?: string) => void;
  openProfile?: () => void;
  openSigning?: () => void;
  openPosition?: () => void;
}

/** Hueco de la formalización cuyo título aparece en el mensaje ("Falta aportar: …"). */
function issueFix(issue: ValidationIssue, handlers: FixHandlers): Fix | null {
  const { procedure, goTo } = handlers;
  const documentsStep: StepKey =
    procedure.kind === 'contract_formalization' ? 'documents' : 'requirements';
  switch (issue.code) {
    case 'PROFILE_INCOMPLETE':
      return handlers.openProfile
        ? { label: 'Completar', onClick: handlers.openProfile }
        : { label: 'Ir al perfil', to: '/perfil' };
    case 'CONTRACT_PLACE':
    case 'PROCEDURE_DATE':
      return handlers.openSigning ? { label: 'Indicar', onClick: handlers.openSigning } : null;
    case 'CONTRACT_CATEGORY':
      return { label: 'Indicar', onClick: () => goTo('situation') };
    case 'APPLICATION_DATE':
      return { label: 'Indicar', onClick: () => goTo('data') };
    case 'SLOT_EMPTY':
      return { label: 'Añadir', onClick: () => goTo('documents', issue.slot) };
    case 'SLOT_NOT_APPLICABLE':
      return { label: 'Revisar', onClick: () => goTo('documents') };
    case 'NO_REQUIREMENT_DOCUMENTS':
      return { label: 'Añadir', onClick: () => goTo('requirements') };
    case 'NO_DEGREE_PROOF':
      return { label: 'Añadir', onClick: () => goTo('requirements', 'degree') };
    case 'NO_MERITS':
    case 'SECTION_SINGLE_ENTRY':
      return { label: 'Ir a méritos', onClick: () => goTo('merits') };
  }
  if (issue.meritId) return { label: 'Abrir el mérito', to: `/meritos/${issue.meritId}` };
  if (issue.code.startsWith('FAMILY_')) {
    return { label: 'Ir a los familiares', to: '/perfil?seccion=familia' };
  }
  if (issue.code.startsWith('POSITION_')) {
    return handlers.openPosition
      ? { label: 'Completar la plaza', onClick: handlers.openPosition }
      : { label: 'Ir a plazas', to: '/plazas' };
  }
  if (issue.documentId) {
    const slot = Object.entries(procedure.documents).find(([, ids]) =>
      ids?.includes(issue.documentId!),
    )?.[0];
    if (slot) {
      return {
        label: 'Ver',
        onClick: () =>
          goTo(documentsStep, procedure.kind === 'contract_formalization' ? slot : undefined),
      };
    }
    // La copia del DNI de la solicitud PCI se elige en el perfil: ahí se cambia por la renovada.
    if (issue.code === 'DOCUMENT_EXPIRED' || issue.code === 'DOCUMENT_EXPIRES_SOON') {
      return { label: 'Cambiar en el perfil', to: '/perfil?seccion=personal' };
    }
    return { label: 'Ir a documentos', to: '/documentos' };
  }
  return null;
}

/** Lista de errores o avisos, cada uno con su acción para corregirlo. */
export function IssueList({
  issues,
  kind,
  handlers,
}: {
  issues: ValidationIssue[];
  kind: 'error' | 'warning';
  handlers: FixHandlers;
}) {
  if (issues.length === 0) return null;
  return (
    <Stack gap="xs">
      {issues.map((issue, index) => {
        const fix = issueFix(issue, handlers);
        return (
          <Paper key={index} withBorder radius="md" px="md" py="sm">
            <Group wrap="nowrap" gap="sm" align="center">
              <ThemeIcon
                variant="light"
                color={kind === 'error' ? 'red' : 'yellow'}
                radius="xl"
                size={28}
                style={{ flexShrink: 0 }}
                aria-label={kind === 'error' ? 'Error' : 'Aviso'}
                role="img"
              >
                {kind === 'error' ? <IconX size={16} /> : <IconAlertTriangle size={16} />}
              </ThemeIcon>
              <Text size="sm" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                {issue.message}
              </Text>
              {fix &&
                ('to' in fix ? (
                  <Button component={Link} to={fix.to} size="xs" variant="light">
                    {fix.label}
                  </Button>
                ) : (
                  <Button size="xs" variant="light" onClick={fix.onClick}>
                    {fix.label}
                  </Button>
                ))}
            </Group>
          </Paper>
        );
      })}
    </Stack>
  );
}
