import { Box, Collapse, Divider, Group, Paper, Text, UnstyledButton } from '@mantine/core';
import { IconChevronDown } from '@tabler/icons-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { type ItemStatus, StatusIcon } from '../ui';

/**
 * Fila de una lista de comprobación: estado, título, resumen y una acción principal. Al pulsarla se
 * despliega su contenido (solo el de esa fila).
 */
export function ChecklistRow({
  status,
  title,
  summary,
  badges,
  action,
  expanded,
  onToggle,
  children,
}: {
  status: ItemStatus;
  title: ReactNode;
  summary: ReactNode;
  badges?: ReactNode;
  /** Acción principal visible sin desplegar (p. ej. "Usar"). */
  action?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Al abrirse desde otro paso (p. ej. "Añadir" en Revisar), se lleva a la vista.
  useEffect(() => {
    if (expanded) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [expanded]);

  return (
    <Paper withBorder radius="lg" ref={ref}>
      <Group wrap="nowrap" gap="sm" px="md" py="sm">
        <UnstyledButton
          onClick={onToggle}
          aria-expanded={expanded}
          style={{ flex: 1, minWidth: 0 }}
        >
          <Group wrap="nowrap" gap="sm">
            <StatusIcon status={status} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Group gap={6}>
                <Text fw={600}>{title}</Text>
                {badges}
              </Group>
              <Text size="sm" c="dimmed" lineClamp={2} style={{ overflowWrap: 'anywhere' }}>
                {summary}
              </Text>
            </div>
            <IconChevronDown
              size={18}
              aria-hidden
              style={{
                flexShrink: 0,
                color: 'var(--mantine-color-dimmed)',
                transform: expanded ? 'rotate(180deg)' : undefined,
                transition: 'transform 150ms ease',
              }}
            />
          </Group>
        </UnstyledButton>
        {action && !expanded && <Box style={{ flexShrink: 0 }}>{action}</Box>}
      </Group>
      <Collapse expanded={expanded}>
        <Divider />
        <Box p="md">{expanded && children}</Box>
      </Collapse>
    </Paper>
  );
}
