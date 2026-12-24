import type { ProcedureDto, ProcedureDtoOf, ProcedureKind } from '@docunex/shared';
import {
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  Paper,
  Progress,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconCircleCheck, IconRefresh, IconWand } from '@tabler/icons-react';
import { formatIsoDate } from '../../utils/format';
import { packageFileUrl, useGenerate, usePackage, usePackageProgress, useValidation } from '../api';
import { SigningFields } from '../contract/SigningFields';
import type { StepProps } from '../kinds';
import { Disclosure, StepFooter } from '../ui';
import { type FixHandlers, IssueList } from './issues';
import { PackageDetails, PackageFiles } from './Package';
import { RegistryGuide } from './RegistryGuide';
import { PendingAfterRegistry, RegistrationSummary } from './Registration';

const DESCRIPTIONS: Record<ProcedureKind, string> = {
  pci_application:
    'Un único PDF con el Anexo III, tu DNI, el currículum, la hoja índice y los justificantes numerados.',
  contract_formalization:
    'La solicitud con los impresos y las copias (para firmar), la declaración jurada (sin firmar) y tus documentos electrónicos originales, intactos.',
};

/** ⑤ Presentar: generar la documentación y la guía para registrarla en RedSara. */
export function SubmitStep({ procedure, locked, onBack, goTo }: StepProps) {
  const entry = procedure.registryEntries[0];
  const pkg = procedure.latestPackage;

  if (entry) {
    // El expediente presentado es siempre la última versión: después ya no se puede regenerar.
    const presented = pkg?.id === entry.packageId ? pkg : null;
    return (
      <Stack gap="lg">
        <RegistrationSummary procedure={procedure} entry={entry} />
        <PendingAfterRegistry procedure={procedure} />
        <Paper withBorder radius="lg" p="lg">
          <Stack gap="md">
            <Title order={3} fz="h4">
              Lo que presentaste
            </Title>
            {presented ? (
              <>
                <PackageFiles pkg={presented} />
                <DetailsDisclosure packageId={presented.id} kind={procedure.kind} />
              </>
            ) : (
              <Anchor href={packageFileUrl(entry.packageId)} target="_blank" size="sm">
                Ver el expediente presentado
              </Anchor>
            )}
          </Stack>
        </Paper>
        {presented && (
          <Disclosure label="Guía de registro">
            <RegistryGuide procedure={procedure} pkg={presented} reference />
          </Disclosure>
        )}
        <StepFooter onBack={onBack} />
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <GenerateCard procedure={procedure} locked={locked} goTo={goTo} />
      {pkg?.status === 'done' && (
        <Stack gap="sm">
          <Title order={3} fz="h4">
            Preséntalo en RedSara
          </Title>
          <RegistryGuide procedure={procedure} pkg={pkg} />
        </Stack>
      )}
      <StepFooter onBack={onBack} />
    </Stack>
  );
}

function DetailsDisclosure({ packageId, kind }: { packageId: string; kind: ProcedureKind }) {
  return (
    <Disclosure label="Ver detalle">
      <LoadedDetails packageId={packageId} kind={kind} />
    </Disclosure>
  );
}

function LoadedDetails({ packageId, kind }: { packageId: string; kind: ProcedureKind }) {
  const { data: pkg, isPending } = usePackage(packageId);
  if (isPending || !pkg) return <Loader size="sm" />;
  return <PackageDetails pkg={pkg} kind={kind} />;
}

/** Tarjeta principal: generar → progreso → ficheros resultantes con qué hacer con cada uno. */
function GenerateCard({
  procedure,
  locked,
  goTo,
}: {
  procedure: ProcedureDto;
  locked: boolean;
  goTo: FixHandlers['goTo'];
}) {
  const generate = useGenerate(procedure.id);
  const current = usePackageProgress(procedure.latestPackage);
  const running = current?.status === 'queued' || current?.status === 'running';
  const done = current?.status === 'done';
  const { data: validation } = useValidation(procedure.id, !locked);
  const pending = validation?.errors.length ?? 0;
  // Lo generado ya no refleja los datos actuales: hay que generar una versión nueva.
  const outdated = done && !locked && validation?.outdated === true;

  const start = () =>
    generate.mutate(undefined, {
      onError: (error) =>
        notifications.show({ color: 'red', title: 'No se pudo generar', message: error.message }),
    });

  return (
    <Paper withBorder radius="lg" p="lg">
      <Stack gap="md">
        <Group gap="md" wrap="nowrap" align="flex-start">
          <ThemeIcon
            variant="light"
            color={done ? 'green' : undefined}
            radius="xl"
            size={44}
            aria-hidden
          >
            {done ? <IconCircleCheck size={26} /> : <IconWand size={24} />}
          </ThemeIcon>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Title order={3} fz="h4">
              {done
                ? `Tu documentación está lista (versión ${current.version})`
                : 'Generar la documentación'}
            </Title>
            <Text size="sm" c="dimmed">
              {DESCRIPTIONS[procedure.kind]}
            </Text>
          </div>
        </Group>

        {procedure.kind === 'contract_formalization' && !running && (
          <SigningSummary procedure={procedure} locked={locked} />
        )}

        {running && (
          <Stack gap={6}>
            <Group gap="sm">
              <Loader size="sm" />
              <Text size="sm" fw={500}>
                Generando la versión {current.version}: {current.progress ?? 'en cola'}…
              </Text>
            </Group>
            <Progress value={100} animated striped aria-label="Generando" />
          </Stack>
        )}

        {current?.status === 'failed' && (
          <Stack gap="xs">
            <Text size="sm" fw={600} c="red">
              No se pudo generar la versión {current.version}
            </Text>
            <IssueList issues={current.errors} kind="error" handlers={{ procedure, goTo }} />
          </Stack>
        )}

        {outdated && (
          <Alert color="orange" variant="light" icon={<IconAlertTriangle />}>
            Has cambiado datos o documentos desde que generaste esta versión. Genera una nueva para
            presentar lo que tienes ahora.
          </Alert>
        )}

        {done && (
          <>
            <PackageFiles pkg={current} />
            {current.warnings.length > 0 && (
              <Disclosure
                label={
                  current.warnings.length === 1
                    ? '1 aviso al generar'
                    : `${current.warnings.length} avisos al generar`
                }
              >
                <IssueList
                  issues={current.warnings}
                  kind="warning"
                  handlers={{ procedure, goTo }}
                />
              </Disclosure>
            )}
            <DetailsDisclosure packageId={current.id} kind={procedure.kind} />
          </>
        )}

        {!locked && !running && (
          <Stack gap="xs">
            {pending > 0 && (
              <Text size="sm" c="orange">
                {pending === 1 ? 'Falta 1 cosa' : `Faltan ${pending} cosas`} antes de generar.{' '}
                <Anchor component="button" type="button" inherit onClick={() => goTo('review')}>
                  Ver en «Revisar»
                </Anchor>
              </Text>
            )}
            <Group>
              <Button
                size={done && !outdated ? 'sm' : 'md'}
                variant={done && !outdated ? 'default' : 'filled'}
                leftSection={done ? <IconRefresh size={16} /> : <IconWand size={18} />}
                onClick={start}
                loading={generate.isPending}
                disabled={pending > 0}
              >
                {current ? 'Generar de nuevo' : 'Generar documentación'}
              </Button>
              {done && (
                <Text size="xs" c="dimmed">
                  Si cambias algo, vuelve a generarla: cada vez se crea una versión nueva.
                </Text>
              )}
            </Group>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

/** "Se firman en Badajoz, a 24/10/2026", con la opción de cambiarlo. */
function SigningSummary({
  procedure,
  locked,
}: {
  procedure: ProcedureDtoOf<'contract_formalization'>;
  locked: boolean;
}) {
  const { place } = procedure.data;
  const { date } = procedure;
  const complete = Boolean(place && date);
  return (
    <Paper radius="md" px="md" py="sm" bg="var(--mantine-color-default-hover)">
      <Stack gap="xs">
        <Text size="sm">
          {complete
            ? `Los impresos se firman en ${place}, a ${formatIsoDate(date)}.`
            : 'Indica dónde y cuándo se firman los impresos.'}
        </Text>
        {!locked && (
          <Disclosure label="Cambiar" openLabel="Cerrar" defaultOpened={!complete}>
            <SigningFields procedure={procedure} locked={locked} />
          </Disclosure>
        )}
      </Stack>
    </Paper>
  );
}
