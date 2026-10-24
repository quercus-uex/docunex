import { type ProcedureDto, REGISTRY_DESTINATIONS, type RegistryEntryDto } from '@docunex/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
} from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import {
  IconCircleCheck,
  IconEdit,
  IconFirstAidKit,
  IconLock,
  IconLockOpen,
} from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { applyServerErrors } from '../../api/validation';
import { useRegisterProcedure, useSetProcedureStatus, useUpdateRegistryEntry } from '../api';

/**
 * Pendientes tras registrar: la formalización con el justificante de la cita médica necesita
 * presentar después el informe de aptitud.
 */
export function PendingAfterRegistry({ procedure }: { procedure: ProcedureDto }) {
  if (procedure.kind !== 'contract_formalization') return null;
  if (procedure.data.medicalStatus !== 'appointment' || procedure.status === 'closed') return null;
  const destination = REGISTRY_DESTINATIONS[procedure.kind];
  return (
    <Alert
      color="yellow"
      variant="light"
      radius="lg"
      icon={<IconFirstAidKit />}
      title="Pendiente: informe médico"
    >
      Presentaste el justificante de la cita previa. Cuando tengas el informe médico de aptitud,
      preséntalo en RedSara con un nuevo registro al mismo destino ({destination.organism},{' '}
      {destination.organismCode}), citando el nº de registro {procedure.registryEntries[0]?.number}.
      Después, cierra este trámite.
    </Alert>
  );
}

/** Nº de registro anotado, con las acciones para corregirlo y cerrar o reabrir el trámite. */
export function RegistrationSummary({
  procedure,
  entry,
}: {
  procedure: ProcedureDto;
  entry: RegistryEntryDto;
}) {
  const [editing, setEditing] = useState(false);
  const setStatus = useSetProcedureStatus(procedure.id);
  const closed = procedure.status === 'closed';
  const change = (status: 'registered' | 'closed') =>
    setStatus.mutate(status, {
      onError: (error) =>
        notifications.show({ color: 'red', title: 'No se pudo cambiar', message: error.message }),
    });

  return (
    <Paper radius="lg" p="lg" bg="var(--mantine-color-green-light)">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start" gap="md">
          <Group gap="md" wrap="nowrap" align="flex-start" style={{ flex: 1, minWidth: 220 }}>
            <ThemeIcon variant="filled" color="green" radius="xl" size={44} aria-hidden>
              <IconCircleCheck size={26} />
            </ThemeIcon>
            <div style={{ minWidth: 0 }}>
              <Text size="sm">Presentado en RedSara con el nº de registro</Text>
              <Text fw={700} size="lg" style={{ overflowWrap: 'anywhere' }}>
                {entry.number}
              </Text>
              <Text size="sm" c="dimmed">
                {dayjs(entry.registeredAt).format('DD/MM/YYYY [a las] HH:mm')} · expediente versión{' '}
                {entry.packageVersion}
              </Text>
            </div>
          </Group>
          <Group gap="xs">
            <Button
              variant="default"
              size="sm"
              leftSection={<IconEdit size={16} />}
              onClick={() => setEditing(true)}
            >
              Corregir
            </Button>
            {closed ? (
              <Button
                variant="default"
                size="sm"
                leftSection={<IconLockOpen size={16} />}
                loading={setStatus.isPending}
                onClick={() => change('registered')}
              >
                Reabrir
              </Button>
            ) : (
              <Button
                variant="default"
                size="sm"
                leftSection={<IconLock size={16} />}
                loading={setStatus.isPending}
                onClick={() => change('closed')}
              >
                Cerrar trámite
              </Button>
            )}
          </Group>
        </Group>
        {entry.notes && (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {entry.notes}
          </Text>
        )}
        {closed && (
          <Badge variant="light" color="gray" style={{ alignSelf: 'flex-start' }}>
            Cerrado: el proceso ha terminado
          </Badge>
        )}
      </Stack>
      <Modal opened={editing} onClose={() => setEditing(false)} title="Corregir el asiento">
        <RegistryEntryForm procedure={procedure} entry={entry} onDone={() => setEditing(false)} />
      </Modal>
    </Paper>
  );
}

/** Fecha y hora locales tal como las usa `DateTimePicker`. */
const PICKER_FORMAT = 'YYYY-MM-DD HH:mm:ss';

const formSchema = z.object({
  number: z.string().trim().min(1, 'Obligatorio').max(100, 'Máximo 100 caracteres'),
  registeredAt: z.string('Obligatorio').min(1, 'Obligatorio'),
  notes: z.string().max(2000, 'Máximo 2000 caracteres'),
});

/** Alta o corrección del nº de registro. Al darlo de alta, el trámite pasa a registrado. */
export function RegistryEntryForm({
  procedure,
  entry,
  onDone,
}: {
  procedure: ProcedureDto;
  entry?: RegistryEntryDto;
  onDone?: () => void;
}) {
  const register = useRegisterProcedure(procedure.id);
  const update = useUpdateRegistryEntry(procedure.id);
  const mutation = entry ? update : register;
  const {
    control,
    register: field,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: {
      number: entry?.number ?? '',
      registeredAt: dayjs(entry?.registeredAt).format(PICKER_FORMAT),
      notes: entry?.notes ?? '',
    },
  });

  const submit = handleSubmit(({ registeredAt, ...values }) => {
    const input = { ...values, registeredAt: dayjs(registeredAt).toISOString() };
    const callbacks = {
      onSuccess: () => {
        notifications.show({
          color: 'green',
          message: entry ? 'Asiento corregido' : 'Trámite registrado',
        });
        onDone?.();
      },
      onError: (error: Error) => {
        if (!applyServerErrors(error, setError)) {
          notifications.show({ color: 'red', title: 'No se pudo guardar', message: error.message });
        }
      },
    };
    if (entry) update.mutate({ entryId: entry.id, ...input }, callbacks);
    else register.mutate(input, callbacks);
  });

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            label="Número de registro"
            placeholder="REGAGE…"
            withAsterisk
            error={errors.number?.message}
            {...field('number')}
          />
          <Controller
            control={control}
            name="registeredAt"
            render={({ field: { value, onChange } }) => (
              <DateTimePicker
                label="Fecha y hora del registro"
                withAsterisk
                valueFormat="DD/MM/YYYY HH:mm"
                value={value}
                onChange={(next) => onChange(next ?? '')}
                error={errors.registeredAt?.message}
              />
            )}
          />
        </SimpleGrid>
        <Textarea
          label="Notas"
          description="Por ejemplo, dónde has guardado el justificante"
          autosize
          minRows={2}
          error={errors.notes?.message}
          {...field('notes')}
        />
        <Group justify="flex-end">
          <Button type="submit" loading={mutation.isPending}>
            {entry ? 'Guardar' : 'Marcar como registrado'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
