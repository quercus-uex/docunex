import { POSITION_STAGE_LABELS, type PositionDto, type ProcedureDto } from '@docunex/shared';
import { Anchor, Button, Group, Modal, Paper, Select, Stack, Text, ThemeIcon } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconBriefcase, IconEdit, IconExternalLink } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { usePositions } from '../positions/api';
import { PositionFormModal } from '../positions/PositionFormModal';
import { useUpdateProcedure } from './api';

/**
 * Resumen de la plaza del trámite con un botón "Editar" que permite cambiar de plaza, editar sus
 * datos y, con `children`, los datos propios del trámite que dependen de ella.
 */
export function PositionCard({
  procedure,
  locked,
  details,
  missing = [],
  children,
}: {
  procedure: ProcedureDto;
  locked: boolean;
  /** Líneas de detalle bajo el título (categoría, fecha de resolución…). */
  details?: ReactNode;
  /** Datos de la plaza que faltan y hacen falta en los impresos. */
  missing?: string[];
  /** Campos adicionales del modal de edición. */
  children?: ReactNode;
}) {
  const { data: positions = [] } = usePositions();
  const update = useUpdateProcedure(procedure.id);
  const [editing, setEditing] = useState(false);
  const [editingPosition, setEditingPosition] = useState<PositionDto | undefined>();
  const position = positions.find((p) => p.id === procedure.position.id);
  const stageUrl = position?.uexStatus?.documents[position.uexStatus.stage];

  const openPosition = () => {
    setEditing(false);
    setEditingPosition(position);
  };

  return (
    <Paper withBorder radius="lg" p="md">
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Group gap="xs" wrap="nowrap">
            <ThemeIcon variant="light" radius="xl" size={28} aria-hidden>
              <IconBriefcase size={16} />
            </ThemeIcon>
            <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
              Plaza
            </Text>
          </Group>
          {!locked && (
            <Button
              variant="default"
              size="xs"
              leftSection={<IconEdit size={14} />}
              onClick={() => setEditing(true)}
            >
              Editar
            </Button>
          )}
        </Group>
        <Text fw={700} size="lg" style={{ overflowWrap: 'anywhere' }}>
          {procedure.position.code}
        </Text>
        {procedure.position.title && (
          <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
            {procedure.position.title}
          </Text>
        )}
        {details}
        {missing.length > 0 && (
          <Text size="sm" c="orange">
            Falta en la plaza: {missing.join(', ')}.{' '}
            {!locked && position && (
              <Anchor component="button" type="button" inherit onClick={openPosition}>
                Completar
              </Anchor>
            )}
          </Text>
        )}
        {position?.uexStatus && stageUrl && (
          <Anchor href={stageUrl} target="_blank" rel="noreferrer" size="sm" underline="hover">
            <Group gap={4} component="span">
              {POSITION_STAGE_LABELS[position.uexStatus.stage]}
              <IconExternalLink size={14} />
            </Group>
          </Anchor>
        )}
      </Stack>

      <Modal opened={editing} onClose={() => setEditing(false)} title="Plaza del trámite">
        <Stack>
          <Select
            label="Plaza"
            data={positions.map((p) => ({
              value: p.id,
              label: p.title ? `${p.code} · ${p.title}` : p.code,
            }))}
            value={procedure.position.id}
            onChange={(value) =>
              value &&
              update.mutate(
                { positionId: value },
                {
                  onError: (error) =>
                    notifications.show({
                      color: 'red',
                      title: 'No se pudo cambiar la plaza',
                      message: error.message,
                    }),
                },
              )
            }
            allowDeselect={false}
            searchable
            disabled={update.isPending}
          />
          {children}
          <Group justify="space-between">
            <Button
              variant="subtle"
              leftSection={<IconEdit size={16} />}
              onClick={openPosition}
              disabled={!position}
            >
              Editar los datos de la plaza
            </Button>
            <Button onClick={() => setEditing(false)}>Hecho</Button>
          </Group>
        </Stack>
      </Modal>
      <PositionFormModal position={editingPosition} onClose={() => setEditingPosition(undefined)} />
    </Paper>
  );
}
