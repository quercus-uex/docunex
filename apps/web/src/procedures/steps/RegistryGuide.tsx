import {
  defaultTexts,
  type PackageSummaryDto,
  type ProcedureDto,
  REDSARA,
  REGISTRY_DESTINATIONS,
  registrySubject,
} from '@docunex/shared';
import {
  ActionIcon,
  Alert,
  Anchor,
  Box,
  Button,
  Collapse,
  CopyButton,
  Group,
  List,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  ThemeIcon,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDownload,
  IconExternalLink,
  IconFileZip,
} from '@tabler/icons-react';
import { type ReactNode, useEffect, useState } from 'react';
import { formatMegabytes } from '../../utils/format';
import { packageFileUrl, packageZipUrl, useUpdateProcedure } from '../api';
import { SaveIndicator } from '../SaveIndicator';
import { useAutoSave } from '../useAutoSave';
import { RegistryEntryForm } from './Registration';

interface GuideStep {
  id: string;
  title: string;
  content: ReactNode;
}

/** Pasos ya hechos de la guía, guardados en este navegador por trámite y versión del expediente. */
function useGuideProgress(procedureId: string, packageId: string) {
  const key = `docunex:guia-registro:${procedureId}`;
  const [done, setDone] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? 'null') as {
        packageId?: string;
        done?: unknown;
      } | null;
      // Con un expediente nuevo se empieza de cero: hay que volver a descargarlo y firmarlo.
      if (stored?.packageId !== packageId || !Array.isArray(stored.done)) return [];
      return stored.done.filter((id): id is string => typeof id === 'string');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ packageId, done }));
    } catch {
      // Sin almacenamiento (navegación privada…): el progreso solo dura mientras la página.
    }
  }, [key, packageId, done]);
  return [done, setDone] as const;
}

/**
 * Guía para presentar en RedSara como lista de pasos: solo el paso en curso está abierto y cada uno
 * se marca como hecho. Al final, se anota el nº de registro. Con `reference` (trámite ya registrado)
 * solo se consulta.
 */
export function RegistryGuide({
  procedure,
  pkg,
  reference = false,
}: {
  procedure: ProcedureDto;
  pkg: PackageSummaryDto;
  reference?: boolean;
}) {
  const steps = guideSteps(procedure, pkg, reference);
  const [done, setDone] = useGuideProgress(procedure.id, pkg.id);
  const firstPending = steps.find((step) => !done.includes(step.id))?.id ?? 'register';
  const [opened, setOpened] = useState<string | null>(reference ? null : firstPending);

  const markDone = (id: string) => {
    const next = [...new Set([...done, id])];
    setDone(next);
    setOpened(steps.find((step) => !next.includes(step.id))?.id ?? 'register');
  };
  const count = steps.filter((step) => done.includes(step.id)).length;

  return (
    <Stack gap="xs">
      {!reference && (
        <Text size="sm" c="dimmed">
          {count === steps.length
            ? 'Has hecho todos los pasos: anota el número de registro.'
            : `${count} de ${steps.length} pasos hechos. Márcalos según avanzas; se recuerdan en este navegador.`}
        </Text>
      )}
      {steps.map((step, index) => {
        const isDone = !reference && done.includes(step.id);
        return (
          <GuideRow
            key={step.id}
            number={index + 1}
            title={step.title}
            done={isDone}
            opened={opened === step.id}
            onToggle={() => setOpened((current) => (current === step.id ? null : step.id))}
          >
            {step.content}
            {!reference && (
              <Group justify="flex-end" mt="sm">
                {isDone ? (
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => setDone(done.filter((id) => id !== step.id))}
                  >
                    Marcar como pendiente
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    leftSection={<IconCheck size={16} />}
                    onClick={() => markDone(step.id)}
                  >
                    Hecho
                  </Button>
                )}
              </Group>
            )}
          </GuideRow>
        );
      })}
      {!reference && (
        <GuideRow
          number={steps.length + 1}
          title="Anota el número de registro"
          done={false}
          opened={opened === 'register'}
          onToggle={() => setOpened((current) => (current === 'register' ? null : 'register'))}
        >
          <Text size="sm">
            Cópialo del justificante que da RedSara. El trámite pasará a <strong>registrado</strong>{' '}
            y ya no se podrá modificar ni volver a generar.
          </Text>
          <Box mt="sm">
            <RegistryEntryForm procedure={procedure} />
          </Box>
        </GuideRow>
      )}
    </Stack>
  );
}

function GuideRow({
  number,
  title,
  done,
  opened,
  onToggle,
  children,
}: {
  number: number;
  title: string;
  done: boolean;
  opened: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <Paper withBorder radius="lg">
      <UnstyledButton onClick={onToggle} aria-expanded={opened} w="100%" px="md" py="sm">
        <Group wrap="nowrap" gap="sm">
          <ThemeIcon
            radius="xl"
            size={32}
            variant={done ? 'filled' : 'light'}
            color={done ? 'green' : opened ? undefined : 'gray'}
            aria-label={done ? 'Hecho' : `Paso ${number}`}
            role="img"
          >
            {done ? (
              <IconCheck size={18} />
            ) : (
              <Text size="sm" fw={700} inherit>
                {number}
              </Text>
            )}
          </ThemeIcon>
          <Text
            fw={opened ? 700 : 600}
            c={done && !opened ? 'dimmed' : undefined}
            style={{ flex: 1, minWidth: 0 }}
          >
            {title}
          </Text>
          <IconChevronDown
            size={18}
            aria-hidden
            style={{
              flexShrink: 0,
              color: 'var(--mantine-color-dimmed)',
              transform: opened ? 'rotate(180deg)' : undefined,
              transition: 'transform 150ms ease',
            }}
          />
        </Group>
      </UnstyledButton>
      <Collapse expanded={opened}>
        <Box px="md" pb="md" pl={{ base: 'md', sm: 60 }}>
          {children}
        </Box>
      </Collapse>
    </Paper>
  );
}

function guideSteps(
  procedure: ProcedureDto,
  pkg: PackageSummaryDto,
  reference: boolean,
): GuideStep[] {
  const destination = REGISTRY_DESTINATIONS[procedure.kind];
  const common = {
    login: {
      id: 'login',
      title: 'Entra en el registro electrónico',
      content: (
        <Stack gap="xs">
          <Text size="sm">
            Identifícate con el DNIe o el certificado y empieza un registro nuevo.
          </Text>
          <Button
            component="a"
            href={REDSARA.url}
            target="_blank"
            rel="noreferrer"
            variant="default"
            rightSection={<IconExternalLink size={16} />}
            style={{ alignSelf: 'flex-start' }}
          >
            Abrir rec.redsara.es
          </Button>
        </Stack>
      ),
    },
    destination: {
      id: 'destination',
      title: 'Elige el organismo destinatario',
      content: (
        <Stack gap="xs">
          <Text size="sm">Abre el buscador de organismos y selecciona:</Text>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
            <CopyField label="Nivel de administración" value={destination.administrationLevel} />
            <CopyField label="Comunidad autónoma" value={destination.region} />
            <CopyField label="Buscar" value={destination.organism} />
            <CopyField
              label="Código del organismo (para comprobarlo)"
              value={destination.organismCode}
            />
          </SimpleGrid>
          <Text size="sm" c="dimmed">
            Pulsa «Filtrar» y selecciona «{destination.organism}».
          </Text>
        </Stack>
      ),
    },
    texts: {
      id: 'texts',
      title: 'Rellena asunto, expone y solicita',
      content: (
        <Stack gap="xs">
          <CopyField
            label={procedure.kind === 'pci_application' ? 'Asunto (código de la plaza)' : 'Asunto'}
            value={registrySubject(procedure.kind, procedure.position)}
          />
          <RedSaraText procedure={procedure} field="expone" readOnly={reference} />
          <RedSaraText procedure={procedure} field="solicita" readOnly={reference} />
        </Stack>
      ),
    },
    send: {
      id: 'send',
      title: 'Firma el envío y guarda el justificante',
      content: (
        <Text size="sm">
          RedSara vuelve a pedir AutoFirma para firmar el registro. Descarga el justificante: en él
          están el número de registro, la fecha y la hora.
        </Text>
      ),
    },
  } satisfies Record<string, GuideStep>;
  const limits = (
    <List.Item>
      Límites de RedSara: {formatMegabytes(REDSARA.maxFileBytes)} por fichero,{' '}
      {formatMegabytes(REDSARA.maxTotalBytes)} en total y {REDSARA.maxFiles} ficheros como mucho.
    </List.Item>
  );

  if (procedure.kind === 'pci_application') {
    const size = pkg.size;
    const tooBig = size !== null && size > REDSARA.maxFileBytes;
    return [
      {
        id: 'download',
        title: 'Descarga el expediente y revísalo',
        content: (
          <Stack gap="xs">
            <Group>
              <Button
                component="a"
                href={packageFileUrl(pkg.id)}
                download
                leftSection={<IconDownload size={16} />}
              >
                Descargar el PDF
              </Button>
              {size !== null && (
                <Text size="sm" c={tooBig ? 'red' : 'dimmed'}>
                  {formatMegabytes(size)} de {formatMegabytes(REDSARA.maxFileBytes)}
                </Text>
              )}
            </Group>
            {tooBig && (
              <Alert color="red" variant="light">
                Pasa del límite de RedSara por fichero. Quita méritos o sustituye los documentos más
                pesados y vuelve a generarlo antes de presentarlo.
              </Alert>
            )}
          </Stack>
        ),
      },
      {
        id: 'sign',
        title: 'Fírmalo con AutoFirma',
        content: (
          <Text size="sm">
            Abre el PDF con AutoFirma y fírmalo con tu DNIe o tu certificado electrónico. Adjunta en
            RedSara el fichero firmado, no el original. La firma añade unos KB: el expediente se
            genera con un margen por debajo de 10 MB para que quepa.
          </Text>
        ),
      },
      common.login,
      common.destination,
      common.texts,
      {
        id: 'attach',
        title: 'Adjunta el PDF firmado',
        content: (
          <List size="sm" spacing={2}>
            <List.Item>Un único fichero: el expediente completo firmado.</List.Item>
            {limits}
          </List>
        ),
      },
      common.send,
    ];
  }

  return [
    {
      id: 'download',
      title: 'Descarga los ficheros',
      content: (
        <Stack gap="xs">
          <Text size="sm">Revísalos antes de presentarlos.</Text>
          <Button
            component="a"
            href={packageZipUrl(pkg.id)}
            download
            leftSection={<IconFileZip size={16} />}
            style={{ alignSelf: 'flex-start' }}
          >
            Descargar todo (ZIP)
          </Button>
        </Stack>
      ),
    },
    {
      id: 'sign',
      title: 'Firma con AutoFirma solo los que lo indican',
      content: (
        <List size="sm" spacing={4}>
          <List.Item>
            <strong>Firmar con AutoFirma</strong>: la solicitud de formalización con los impresos y
            las copias. Ábrela con AutoFirma, fírmala con tu DNIe o certificado y adjunta el fichero
            firmado.
          </List.Item>
          <List.Item>
            <strong>Presentar sin firmar</strong>: la declaración jurada. Las instrucciones piden no
            firmarla ni fecharla: se firma en el acto de formalización del contrato.
          </List.Item>
          <List.Item>
            <strong>Documento original</strong>: los documentos electrónicos originales (vida
            laboral, título…) se adjuntan tal cual, sin firmarlos ni modificarlos.
          </List.Item>
        </List>
      ),
    },
    common.login,
    common.destination,
    common.texts,
    {
      id: 'attach',
      title: 'Adjunta los ficheros',
      content: (
        <Stack gap="xs">
          <List size="sm" spacing={2}>
            <List.Item>
              Los {pkg.files.length} ficheros, en este orden; la solicitud, ya firmada.
            </List.Item>
            {limits}
          </List>
          {pkg.size !== null && pkg.size > REDSARA.maxTotalBytes && (
            <Alert color="red" variant="light">
              Entre todos pasan de {formatMegabytes(REDSARA.maxTotalBytes)}: preséntalos en dos
              registros (el segundo, citando el nº del primero) o aligera los documentos.
            </Alert>
          )}
        </Stack>
      ),
    },
    common.send,
  ];
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <Paper withBorder radius="md" px="sm" py={6}>
      <Group wrap="nowrap" align="flex-start" gap="xs">
        <div style={{ flex: 1, minWidth: 0 }}>
          <Text size="xs" c="dimmed">
            {label}
          </Text>
          <Text size="sm" fw={500} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {value}
          </Text>
        </div>
        <CopyButton value={value}>
          {({ copied, copy }) => (
            <Tooltip label={copied ? 'Copiado' : 'Copiar'} withArrow>
              <ActionIcon
                variant="subtle"
                color={copied ? 'teal' : 'gray'}
                onClick={copy}
                aria-label={`Copiar ${label}`}
              >
                {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
              </ActionIcon>
            </Tooltip>
          )}
        </CopyButton>
      </Group>
    </Paper>
  );
}

const TEXT_LABELS = { expone: 'Expone', solicita: 'Solicita' } as const;

/** Texto "Expone" o "Solicita" para copiar en RedSara; se puede retocar (se guarda solo). */
function RedSaraText({
  procedure,
  field,
  readOnly,
}: {
  procedure: ProcedureDto;
  field: 'expone' | 'solicita';
  readOnly: boolean;
}) {
  const update = useUpdateProcedure(procedure.id);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(procedure[field]);
  const state = useAutoSave(value, (text) => {
    if (!text.trim()) return Promise.reject(new Error('Vacío'));
    return update.mutateAsync({ [field]: text });
  });
  const label = TEXT_LABELS[field];

  if (!editing) {
    return (
      <Stack gap={4}>
        <CopyField label={label} value={value} />
        {!readOnly && (
          <Anchor
            component="button"
            type="button"
            size="sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setEditing(true)}
          >
            Cambiar el texto
          </Anchor>
        )}
      </Stack>
    );
  }
  return (
    <Stack gap={4}>
      <Textarea
        label={label}
        autosize
        minRows={2}
        value={value}
        onChange={(event) => setValue(event.currentTarget.value)}
        error={value.trim() ? undefined : 'Obligatorio'}
        maxLength={4000}
      />
      <Group justify="space-between" gap="xs">
        <Group gap="md">
          <Anchor
            component="button"
            type="button"
            size="sm"
            onClick={() => setValue(defaultTexts(procedure.kind, procedure.position)[field])}
          >
            Restablecer el texto propuesto
          </Anchor>
          <SaveIndicator state={state} />
        </Group>
        <Button size="xs" variant="default" onClick={() => setEditing(false)}>
          Listo
        </Button>
      </Group>
    </Stack>
  );
}
