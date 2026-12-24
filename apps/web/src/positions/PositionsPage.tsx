import { PROCEDURE_KIND_INFO, PROCEDURE_KINDS, type PositionDto } from '@docunex/shared';
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Center,
  Group,
  Loader,
  Menu,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconDots,
  IconEdit,
  IconPlus,
  IconRefresh,
  IconStack2,
  IconTrash,
  IconWorldSearch,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ProcedureStatusBadge } from '../procedures/ProcedureStatusBadge';
import { formatIsoDate } from '../utils/format';
import { useDeletePosition, usePositions, useSyncUexPositions } from './api';
import { PositionFormModal } from './PositionFormModal';
import { PositionStageBadge } from './PositionStageBadge';
import { UexPositionsModal } from './UexPositionsModal';

/** Al abrir la página se consulta de nuevo la web si el último estado tiene más de una hora. */
const STALE_STATUS_MS = 60 * 60 * 1000;

function isStale(position: PositionDto): boolean {
  return (
    position.uexStatus !== null &&
    Date.now() - new Date(position.uexStatus.syncedAt).getTime() > STALE_STATUS_MS
  );
}

export function PositionsPage() {
  const { data: positions, isPending, error } = usePositions();
  const [editing, setEditing] = useState<PositionDto | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<PositionDto | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const sync = useSyncUexPositions();

  const syncStatuses = (quiet: boolean) =>
    sync.mutate(undefined, {
      onSuccess: ({ updated }) => {
        if (!quiet) {
          notifications.show({
            color: 'green',
            message:
              updated === 1
                ? 'Estado de 1 plaza actualizado'
                : `Estado de ${updated} plazas actualizado`,
          });
        }
      },
      onError: (error) =>
        notifications.show({
          color: 'red',
          title: 'No se pudo consultar la web de la UEx',
          message: error.message,
        }),
    });

  // Las plazas cambian de fase en la web de la UEx: se refrescan solas una vez por visita.
  const autoSynced = useRef(false);
  useEffect(() => {
    if (!autoSynced.current && positions?.some(isStale)) {
      autoSynced.current = true;
      syncStatuses(true);
    }
  });

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Title order={2}>Plazas</Title>
        <Group gap="sm">
          {/* También con plazas añadidas a mano: la consulta las busca por su código. */}
          {positions && positions.length > 0 && (
            <Tooltip label="Consulta en la web de la UEx en qué fase está cada plaza">
              <Button
                variant="subtle"
                leftSection={<IconRefresh size={16} />}
                loading={sync.isPending}
                onClick={() => syncStatuses(false)}
              >
                Actualizar estados
              </Button>
            </Tooltip>
          )}
          <Button
            variant="default"
            leftSection={<IconPlus size={16} />}
            onClick={() => setEditing(null)}
          >
            Añadir a mano
          </Button>
          <Button leftSection={<IconWorldSearch size={16} />} onClick={() => setBrowsing(true)}>
            Buscar en la UEx
          </Button>
        </Group>
      </Group>
      <Text c="dimmed" maw={760}>
        Las plazas PCI a las que te presentas. Búscalas en la web de convocatorias de la UEx para
        traer sus datos y seguir en qué fase están; desde cada plaza puedes empezar sus trámites.
      </Text>
      {error && (
        <Alert color="red" title="No se pudieron cargar las plazas">
          {error.message}
        </Alert>
      )}
      {isPending ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : positions && positions.length > 0 ? (
        <SimpleGrid
          cols={{ base: 1, lg: 2 }}
          component="ul"
          p={0}
          m={0}
          style={{ listStyle: 'none' }}
        >
          {positions.map((position) => (
            <PositionCard
              key={position.id}
              position={position}
              onEdit={() => setEditing(position)}
              onDelete={() => setDeleting(position)}
            />
          ))}
        </SimpleGrid>
      ) : (
        <Text c="dimmed" py="lg">
          Todavía no has añadido ninguna plaza. Búscalas en la web de la UEx o añádelas a mano.
        </Text>
      )}
      <PositionFormModal position={editing} onClose={() => setEditing(undefined)} />
      <UexPositionsModal opened={browsing} onClose={() => setBrowsing(false)} />
      <DeletePositionModal position={deleting} onClose={() => setDeleting(null)} />
    </Stack>
  );
}

function PositionCard({
  position,
  onEdit,
  onDelete,
}: {
  position: PositionDto;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const details = [position.title && position.department, position.area, position.center].filter(
    (detail): detail is string => Boolean(detail),
  );
  return (
    <Paper component="li" withBorder p="md" style={{ display: 'flex', flexDirection: 'column' }}>
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="sm">
        <Stack gap={4} style={{ minWidth: 0 }}>
          <Group gap="xs">
            <Text fw={700} fz="lg">
              {position.code}
            </Text>
            {position.uexStatus && (
              <Tooltip
                multiline
                maw={320}
                disabled={!position.uexStatus.observations}
                label={position.uexStatus.observations}
              >
                <span>
                  <PositionStageBadge
                    stage={position.uexStatus.stage}
                    documents={position.uexStatus.documents}
                  />
                </span>
              </Tooltip>
            )}
          </Group>
          {(position.title ?? position.department) && (
            <Text style={{ overflowWrap: 'anywhere' }}>
              {position.title ?? position.department}
            </Text>
          )}
          {details.length > 0 && (
            <Text size="sm" c="dimmed">
              {details.join(' · ')}
            </Text>
          )}
        </Stack>
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label={`Acciones de la plaza ${position.code}`}
            >
              <IconDots size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<IconEdit size={16} />} onClick={onEdit}>
              Editar
            </Menu.Item>
            <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={onDelete}>
              Eliminar
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>

      <Group gap="lg" mt="sm">
        <div>
          <Text size="xs" c="dimmed">
            Resolución
          </Text>
          {position.resolutionDate ? (
            <Text size="sm">{formatIsoDate(position.resolutionDate)}</Text>
          ) : (
            <Anchor component="button" type="button" size="sm" c="red" onClick={onEdit}>
              Falta: añádela
            </Anchor>
          )}
        </div>
        {position.deadline && (
          <div>
            <Text size="xs" c="dimmed">
              Fin del plazo
            </Text>
            <Text size="sm">{formatIsoDate(position.deadline)}</Text>
          </div>
        )}
      </Group>

      <Group
        gap="xs"
        justify="space-between"
        style={{ marginTop: 'auto', paddingTop: 'var(--mantine-spacing-sm)' }}
      >
        <Group gap="xs">
          {position.procedures.map((procedure) => (
            <Group key={procedure.id} gap={6} wrap="nowrap">
              <Anchor component={Link} to={`/tramites/${procedure.id}`} size="sm">
                {PROCEDURE_KIND_INFO[procedure.kind].shortLabel}
              </Anchor>
              <ProcedureStatusBadge status={procedure.status} />
            </Group>
          ))}
        </Group>
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <Button
              variant="light"
              size="sm"
              leftSection={<IconStack2 size={16} />}
              aria-label={`Nuevo trámite de la plaza ${position.code}`}
            >
              Nuevo trámite
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {PROCEDURE_KINDS.map((kind) => (
              <Menu.Item
                key={kind}
                component={Link}
                to={`/tramites?nuevo=${kind}&plaza=${position.id}`}
              >
                {PROCEDURE_KIND_INFO[kind].label}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      </Group>
    </Paper>
  );
}

function DeletePositionModal({
  position,
  onClose,
}: {
  position: PositionDto | null;
  onClose: () => void;
}) {
  const remove = useDeletePosition();
  const inUse = (position?.procedures.length ?? 0) > 0;
  return (
    <Modal opened={position !== null} onClose={onClose} title="Eliminar plaza">
      <Stack>
        {inUse ? (
          <Alert color="yellow" variant="light">
            La plaza {position?.code} tiene trámites. Elimínalos antes de eliminar la plaza.
          </Alert>
        ) : (
          <Text>¿Seguro que quieres eliminar la plaza {position?.code}?</Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            color="red"
            disabled={inUse}
            loading={remove.isPending}
            onClick={() =>
              position &&
              remove.mutate(position.id, {
                onSuccess: () => {
                  notifications.show({
                    color: 'green',
                    message: `Plaza ${position.code} eliminada`,
                  });
                  onClose();
                },
                onError: (error) =>
                  notifications.show({
                    color: 'red',
                    title: 'No se pudo eliminar',
                    message: error.message,
                  }),
              })
            }
          >
            Eliminar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
