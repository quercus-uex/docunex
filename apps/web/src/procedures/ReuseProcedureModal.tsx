import type { ProcedureDto } from '@docunex/shared';
import { Alert, Anchor, Button, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { usePositions } from '../positions/api';
import { PositionFormModal } from '../positions/PositionFormModal';
import { UexPositionsModal } from '../positions/UexPositionsModal';
import { useDuplicateProcedure } from './api';

/**
 * "Usar para otra convocatoria": elige la plaza nueva y crea un borrador con los mismos méritos y
 * requisitos. Lleva al primer paso del borrador para revisarlo.
 */
export function ReuseProcedureModal({
  procedure,
  opened,
  onClose,
}: {
  procedure: ProcedureDto;
  opened: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { data: positions = [] } = usePositions();
  const duplicate = useDuplicateProcedure(procedure.id);
  const [positionId, setPositionId] = useState<string | null>(null);
  const [adding, setAdding] = useState<'manual' | 'uex' | null>(null);
  const options = positions
    .filter((position) => position.id !== procedure.position.id)
    .map((position) => ({
      value: position.id,
      label: position.title ? `${position.code} · ${position.title}` : position.code,
    }));
  const existing = positions
    .find((position) => position.id === positionId)
    ?.procedures.find((other) => other.kind === procedure.kind);

  const close = () => {
    setPositionId(null);
    onClose();
  };
  const submit = () => {
    if (!positionId) return;
    duplicate.mutate(
      { positionId },
      {
        onSuccess: (copy) => {
          close();
          notifications.show({
            color: 'green',
            message: `Solicitud preparada para la plaza ${copy.position.code}: revísala paso a paso.`,
          });
          void navigate(`/tramites/${copy.id}`);
        },
        onError: (error) =>
          notifications.show({ color: 'red', title: 'No se pudo copiar', message: error.message }),
      },
    );
  };

  return (
    <>
      <Modal
        opened={opened && adding === null}
        onClose={close}
        title="Usar para otra convocatoria"
        size="lg"
      >
        <Stack>
          <Text size="sm">
            Se crea una solicitud nueva con los mismos méritos y documentos de requisitos. La fecha,
            el plazo y los textos para el registro se preparan para la plaza nueva. Esta solicitud
            no cambia.
          </Text>
          <Select
            label="Plaza de la nueva convocatoria"
            placeholder={options.length ? 'Elige la plaza' : 'Añade antes la plaza nueva'}
            data={options}
            value={positionId}
            onChange={setPositionId}
            searchable
            data-autofocus
          />
          <Group gap="md">
            <Anchor component="button" type="button" size="sm" onClick={() => setAdding('uex')}>
              Buscarla en la web de la UEx
            </Anchor>
            <Anchor component="button" type="button" size="sm" onClick={() => setAdding('manual')}>
              Añadirla a mano
            </Anchor>
          </Group>
          {existing && (
            <Alert color="yellow" variant="light">
              Ya tienes una solicitud para esa plaza. Puedes crear otra igualmente.
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancelar
            </Button>
            <Button disabled={!positionId} loading={duplicate.isPending} onClick={submit}>
              Crear la solicitud
            </Button>
          </Group>
        </Stack>
      </Modal>
      <PositionFormModal
        position={adding === 'manual' ? null : undefined}
        onClose={() => setAdding(null)}
        onSaved={(saved) => setPositionId(saved.id)}
      />
      <UexPositionsModal opened={adding === 'uex'} onClose={() => setAdding(null)} />
    </>
  );
}
