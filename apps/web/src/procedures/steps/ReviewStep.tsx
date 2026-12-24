import { PACKAGE_FILE_ROLE_LABELS, type PositionDto, type ValidationResult } from '@docunex/shared';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconCircleCheck, IconListCheck, IconRefresh } from '@tabler/icons-react';
import { useState } from 'react';
import { usePositions } from '../../positions/api';
import { PositionFormModal } from '../../positions/PositionFormModal';
import { MissingProfileFieldsModal } from '../../profile/MissingProfileFieldsModal';
import { formatMegabytes } from '../../utils/format';
import { useValidation } from '../api';
import { SigningFields } from '../contract/SigningFields';
import type { StepProps } from '../kinds';
import { SizeBudget } from '../SizeBudget';
import { Disclosure, StepFooter } from '../ui';
import { type FixHandlers, IssueList } from './issues';
import { Previews } from './Previews';

/**
 * ④ Revisar: qué falta antes de generar (cada cosa con su arreglo), avisos plegados, vistas previas
 * de lo que se genera y, plegados, los detalles técnicos (ficheros y tamaño).
 */
export function ReviewStep(props: StepProps) {
  const { procedure, locked, onBack, onNext, goTo } = props;
  const { data, isPending, error, refetch, isFetching } = useValidation(procedure.id, !locked);
  const { data: positions = [] } = usePositions();
  const [profileOpened, setProfileOpened] = useState(false);
  const [signingOpened, setSigningOpened] = useState(false);
  const [editingPosition, setEditingPosition] = useState<PositionDto | undefined>();
  const position = positions.find((p) => p.id === procedure.position.id);

  const handlers: FixHandlers = {
    procedure,
    goTo,
    openProfile: () => setProfileOpened(true),
    openSigning:
      procedure.kind === 'contract_formalization' ? () => setSigningOpened(true) : undefined,
    openPosition: position ? () => setEditingPosition(position) : undefined,
  };

  const previews = (
    <Stack gap="sm">
      <Title order={3} fz="h4">
        Así quedan tus documentos
      </Title>
      <Text size="sm" c="dimmed">
        {locked
          ? 'Con los datos actuales. Lo que presentaste está en «Presentar».'
          : 'Con tus datos actuales, aunque todavía no hayas generado nada.'}
      </Text>
      <Previews procedure={procedure} />
    </Stack>
  );

  if (locked) {
    return (
      <Stack gap="lg">
        {previews}
        <StepFooter onBack={onBack} onNext={onNext} />
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      {isPending ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : error ? (
        <Alert color="red" title="No se pudo comprobar el trámite">
          {error.message}
        </Alert>
      ) : (
        <>
          <StatusCard
            result={data}
            refreshing={isFetching}
            onRefresh={() => void refetch()}
            onNext={onNext}
          />
          <IssueList issues={data.errors} kind="error" handlers={handlers} />
          {data.warnings.length > 0 && (
            <Disclosure
              label={
                data.warnings.length === 1
                  ? '1 aviso que conviene mirar'
                  : `${data.warnings.length} avisos que conviene mirar`
              }
            >
              <IssueList issues={data.warnings} kind="warning" handlers={handlers} />
            </Disclosure>
          )}
        </>
      )}

      {previews}

      {data && (
        <Disclosure label="Detalles técnicos">
          <TechnicalDetails result={data} />
        </Disclosure>
      )}

      <StepFooter
        onBack={onBack}
        onNext={onNext}
        nextLabel="Siguiente: presentar"
        nextDisabled={!data || data.errors.length > 0}
      />

      <MissingProfileFieldsModal
        opened={profileOpened}
        onClose={() => setProfileOpened(false)}
        kind={procedure.kind}
      />
      {procedure.kind === 'contract_formalization' && (
        <Modal
          opened={signingOpened}
          onClose={() => setSigningOpened(false)}
          title="Firma de los impresos"
          size="lg"
        >
          <Stack>
            <SigningFields procedure={procedure} locked={locked} />
            <Group justify="flex-end">
              <Button onClick={() => setSigningOpened(false)}>Hecho</Button>
            </Group>
          </Stack>
        </Modal>
      )}
      <PositionFormModal position={editingPosition} onClose={() => setEditingPosition(undefined)} />
    </Stack>
  );
}

function StatusCard({
  result,
  refreshing,
  onRefresh,
  onNext,
}: {
  result: ValidationResult;
  refreshing: boolean;
  onRefresh: () => void;
  onNext: () => void;
}) {
  const count = result.errors.length;
  const ready = count === 0;
  return (
    <Paper
      withBorder={!ready}
      radius="lg"
      p="lg"
      bg={ready ? 'var(--mantine-color-green-light)' : undefined}
    >
      <Group justify="space-between" gap="md">
        <Group gap="md" wrap="nowrap" style={{ flex: 1, minWidth: 220 }}>
          <ThemeIcon
            variant="filled"
            color={ready ? 'green' : 'orange'}
            radius="xl"
            size={44}
            aria-hidden
          >
            {ready ? <IconCircleCheck size={26} /> : <IconListCheck size={24} />}
          </ThemeIcon>
          <div>
            <Text fw={700} size="lg">
              {ready
                ? 'Todo listo para generar'
                : count === 1
                  ? 'Te falta 1 cosa'
                  : `Te faltan ${count} cosas`}
            </Text>
            <Text size="sm">
              {ready
                ? 'Mira las vistas previas si quieres y sigue a «Presentar».'
                : count === 1
                  ? 'Corrígela aquí mismo con su botón.'
                  : 'Corrígelas aquí mismo con el botón de cada una.'}
            </Text>
          </div>
        </Group>
        <Group gap="xs">
          <Button
            variant="subtle"
            color="gray"
            leftSection={<IconRefresh size={16} />}
            loading={refreshing}
            onClick={onRefresh}
          >
            Comprobar otra vez
          </Button>
          {ready && <Button onClick={onNext}>Ir a presentar</Button>}
        </Group>
      </Group>
    </Paper>
  );
}

function TechnicalDetails({ result }: { result: ValidationResult }) {
  if (!result.files) {
    return <SizeBudget size={result.sizeEstimate} estimate documents={result.largestDocuments} />;
  }
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        Ficheros que se presentarán en RedSara
      </Text>
      <Table.ScrollContainer minWidth={360}>
        <Table verticalSpacing={4} fz="sm">
          <Table.Tbody>
            {result.files.map((file, index) => (
              <Table.Tr key={index}>
                <Table.Td>
                  {index + 1}. {file.title}
                </Table.Td>
                <Table.Td>
                  <Badge
                    variant="light"
                    size="sm"
                    color={file.role === 'unsigned' ? 'orange' : 'blue'}
                  >
                    {PACKAGE_FILE_ROLE_LABELS[file.role]}
                  </Badge>
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  ≈ {formatMegabytes(file.sizeEstimate)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
