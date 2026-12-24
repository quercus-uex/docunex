import { PROCEDURE_KIND_INFO, PROCEDURE_KINDS, type ProcedureKind } from '@docunex/shared';
import {
  Alert,
  Anchor,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Radio,
  SegmentedControl,
  Select,
  Stack,
  SimpleGrid,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { usePositions } from '../positions/api';
import { PositionFormModal } from '../positions/PositionFormModal';
import { useCreateProcedure, useProcedures } from './api';
import { ProcedureCard } from './ProcedureCard';

export function ProceduresPage() {
  const { data: procedures, isPending, error } = useProcedures();
  const [params, setParams] = useSearchParams();
  // `?nuevo=contract_formalization&plaza=<id>` abre el alta con esos valores (desde Plazas).
  const creating = params.has('nuevo');
  const [filter, setFilter] = useState<'all' | ProcedureKind>('all');
  const shown = procedures?.filter((procedure) => filter === 'all' || procedure.kind === filter);

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Title order={2}>Trámites</Title>
        <Button
          leftSection={<IconPlus size={16} />}
          onClick={() => setParams({ nuevo: '' }, { replace: true })}
        >
          Nuevo trámite
        </Button>
      </Group>
      <Text c="dimmed">
        Cada trámite prepara los ficheros de una plaza listos para firmar y registrar en RedSara: la
        solicitud para participar en el proceso selectivo o, si te proponen, la documentación del
        contrato.
      </Text>
      {error && (
        <Alert color="red" title="No se pudieron cargar los trámites">
          {error.message}
        </Alert>
      )}
      {isPending ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : procedures && procedures.length > 0 ? (
        <>
          <SegmentedControl
            value={filter}
            onChange={(value) => setFilter(value as typeof filter)}
            data={[
              { value: 'all', label: 'Todos' },
              ...PROCEDURE_KINDS.map((kind) => ({
                value: kind,
                label: PROCEDURE_KIND_INFO[kind].shortLabel,
              })),
            ]}
            aria-label="Tipo de trámite"
            style={{ alignSelf: 'flex-start' }}
          />
          <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }}>
            {shown?.map((procedure) => (
              <ProcedureCard key={procedure.id} procedure={procedure} />
            ))}
          </SimpleGrid>
        </>
      ) : (
        <Text c="dimmed" py="lg">
          Todavía no has creado ningún trámite.
        </Text>
      )}
      <NewProcedureModal
        opened={creating}
        initialKind={(params.get('nuevo') as ProcedureKind | null) || null}
        initialPositionId={params.get('plaza')}
        onClose={() => setParams({}, { replace: true })}
      />
    </Stack>
  );
}

/** Alta de un trámite: tipo y plaza. */
export function NewProcedureModal({
  opened,
  initialKind,
  initialPositionId,
  onClose,
}: {
  opened: boolean;
  initialKind: ProcedureKind | null;
  initialPositionId: string | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { data: positions = [] } = usePositions();
  const create = useCreateProcedure();
  const [kind, setKind] = useState<ProcedureKind | null>(null);
  const [positionId, setPositionId] = useState<string | null>(null);
  const [addingPosition, setAddingPosition] = useState(false);
  const [lastOpened, setLastOpened] = useState(false);
  // Al abrirse, parte de los valores de la URL.
  if (opened !== lastOpened) {
    setLastOpened(opened);
    if (opened) {
      setKind(initialKind && PROCEDURE_KINDS.includes(initialKind) ? initialKind : null);
      setPositionId(initialPositionId);
    }
  }
  const position = positions.find((p) => p.id === positionId);
  const existing = position?.procedures.find((procedure) => procedure.kind === kind);

  const submit = () => {
    if (!kind || !positionId) return;
    create.mutate(
      { kind, positionId },
      {
        onSuccess: (procedure) => {
          onClose();
          void navigate(`/tramites/${procedure.id}`);
        },
        onError: (error) =>
          notifications.show({ color: 'red', title: 'No se pudo crear', message: error.message }),
      },
    );
  };

  return (
    <>
      <Modal opened={opened && !addingPosition} onClose={onClose} title="Nuevo trámite" size="lg">
        <Stack>
          <Radio.Group
            label="¿Qué quieres presentar?"
            value={kind}
            onChange={(value) => setKind(value as ProcedureKind)}
          >
            <Stack gap="sm" mt="xs">
              {PROCEDURE_KINDS.map((option) => (
                <Radio.Card key={option} value={option} p="md" radius="md">
                  <Group wrap="nowrap" align="flex-start">
                    <Radio.Indicator />
                    <div>
                      <Text fw={600}>{PROCEDURE_KIND_INFO[option].label}</Text>
                      <Text size="sm" c="dimmed">
                        {PROCEDURE_KIND_INFO[option].description}
                      </Text>
                      <Text size="xs" c="dimmed" mt={4}>
                        {PROCEDURE_KIND_INFO[option].output}
                      </Text>
                    </div>
                  </Group>
                </Radio.Card>
              ))}
            </Stack>
          </Radio.Group>
          <Select
            label="Plaza"
            placeholder={positions.length ? 'Elige la plaza' : 'Añade antes una plaza'}
            data={positions.map((p) => ({
              value: p.id,
              label: p.title ? `${p.code} · ${p.title}` : p.code,
            }))}
            value={positionId}
            onChange={setPositionId}
            searchable
          />
          <Anchor
            component="button"
            type="button"
            size="sm"
            onClick={() => setAddingPosition(true)}
          >
            Añadir una plaza nueva
          </Anchor>
          {kind === 'pci_application' && (
            <Text size="sm" c="dimmed">
              Se seleccionan todos tus méritos; podrás quitar los que no quieras incluir.
            </Text>
          )}
          {existing && (
            <Alert color={kind === 'contract_formalization' ? 'red' : 'yellow'} variant="light">
              Ya tienes este trámite para la plaza {position?.code}.{' '}
              <Anchor component={Link} to={`/tramites/${existing.id}`} onClick={onClose} inherit>
                Abrirlo
              </Anchor>
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancelar
            </Button>
            <Button disabled={!kind || !positionId} loading={create.isPending} onClick={submit}>
              Crear
            </Button>
          </Group>
        </Stack>
      </Modal>
      <PositionFormModal
        position={addingPosition ? null : undefined}
        onClose={() => setAddingPosition(false)}
        onSaved={(saved) => setPositionId(saved.id)}
      />
    </>
  );
}
