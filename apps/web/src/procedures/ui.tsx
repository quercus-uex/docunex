import { Box, Button, Collapse, Group, ThemeIcon, UnstyledButton, Text } from '@mantine/core';
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconCircleDashed,
  IconPoint,
} from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';

/** Botones para moverse entre los pasos del asistente, al final de cada uno. */
export function StepFooter({
  onBack,
  onNext,
  nextLabel = 'Siguiente',
  nextDisabled = false,
  aside,
}: {
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  /** A la izquierda: p. ej. el indicador de guardado. */
  aside?: ReactNode;
}) {
  return (
    <Group justify="space-between" mt="md" gap="sm">
      <div>{aside}</div>
      <Group gap="sm">
        {onBack && (
          <Button variant="default" onClick={onBack}>
            Anterior
          </Button>
        )}
        {onNext && (
          <Button onClick={onNext} disabled={nextDisabled}>
            {nextLabel}
          </Button>
        )}
      </Group>
    </Group>
  );
}

/**
 * Contenido secundario plegado tras un enlace ("Más información", "Ver detalle"...). El contenido
 * no se monta hasta que se abre por primera vez (p. ej. visores de PDF).
 */
export function Disclosure({
  label,
  openLabel,
  defaultOpened = false,
  children,
  icon,
}: {
  label: ReactNode;
  /** Texto del enlace cuando está abierto; por defecto, el mismo. */
  openLabel?: ReactNode;
  defaultOpened?: boolean;
  children: ReactNode;
  icon?: ReactNode;
}) {
  const [opened, setOpened] = useState(defaultOpened);
  const [mounted, setMounted] = useState(defaultOpened);
  return (
    <Box>
      <UnstyledButton
        onClick={() => {
          setOpened((value) => !value);
          setMounted(true);
        }}
        aria-expanded={opened}
        c="var(--mantine-primary-color-filled)"
        fz="sm"
        fw={500}
      >
        <Group gap={6} wrap="nowrap">
          {icon}
          <span>{opened && openLabel ? openLabel : label}</span>
          <IconChevronDown
            size={16}
            style={{
              transform: opened ? 'rotate(180deg)' : undefined,
              transition: 'transform 150ms ease',
            }}
            aria-hidden
          />
        </Group>
      </UnstyledButton>
      <Collapse expanded={opened}>
        <Box pt="sm">{mounted && children}</Box>
      </Collapse>
    </Box>
  );
}

export type ItemStatus = 'done' | 'missing' | 'optional' | 'warning';

const STATUS_ICONS: Record<ItemStatus, { color: string; icon: ReactNode; label: string }> = {
  done: { color: 'green', icon: <IconCheck size={18} stroke={2.5} />, label: 'Listo' },
  missing: { color: 'red', icon: <IconPoint size={20} />, label: 'Falta' },
  optional: { color: 'gray', icon: <IconCircleDashed size={18} />, label: 'Opcional' },
  warning: { color: 'yellow', icon: <IconAlertTriangle size={18} />, label: 'Revisar' },
};

/** Icono de estado de un elemento de una lista de comprobación. */
export function StatusIcon({ status }: { status: ItemStatus }) {
  const { color, icon, label } = STATUS_ICONS[status];
  return (
    <ThemeIcon
      variant="light"
      color={color}
      radius="xl"
      size={32}
      style={{ flexShrink: 0 }}
      aria-label={label}
      role="img"
    >
      {icon}
    </ThemeIcon>
  );
}

/** Texto de apoyo breve bajo un título de paso. */
export function StepIntro({ children }: { children: ReactNode }) {
  return (
    <Text c="dimmed" size="sm" maw={720}>
      {children}
    </Text>
  );
}
