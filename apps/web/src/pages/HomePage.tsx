import { isProcedureLocked, PROCEDURE_KIND_INFO, PROCEDURE_KINDS } from '@docunex/shared';
import {
  Anchor,
  Button,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import {
  IconArrowRight,
  IconAward,
  IconCircleCheck,
  IconFiles,
  IconPlus,
  IconSparkles,
  IconStack2,
  IconUser,
  type TablerIcon,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useDocuments } from '../documents/api';
import { documentsToReview } from '../documents/kinds';
import { useMerits } from '../merits/api';
import { useProcedures } from '../procedures/api';
import { ProcedureCard } from '../procedures/ProcedureCard';
import { ProcedureKindBadge } from '../procedures/ProcedureKindBadge';
import { useProfile } from '../profile/api';
import { PROFILE_TAB_PARAMS } from '../profile/form';
import { pendingByTab, profileCompleteness } from '../profile/missing';

interface HomeStep {
  to: string;
  title: string;
  description: string;
  icon: TablerIcon;
}

const STEPS: HomeStep[] = [
  {
    to: '/perfil',
    title: 'Completa tu perfil',
    description: 'Tus datos rellenan todos los impresos. Se escriben una vez.',
    icon: IconUser,
  },
  {
    to: '/documentos',
    title: 'Sube tus documentos',
    description: 'DNI, títulos, vida laboral… Se reutilizan en todos los trámites.',
    icon: IconFiles,
  },
  {
    to: '/meritos',
    title: 'Registra tus méritos',
    description: 'Para las solicitudes de plaza, cada mérito con sus justificantes.',
    icon: IconAward,
  },
  {
    to: '/tramites',
    title: 'Prepara un trámite',
    description: 'Revisa y genera los ficheros listos para firmar y registrar en RedSara.',
    icon: IconStack2,
  },
];

export function HomePage() {
  const { data: procedures, isPending } = useProcedures();
  const active = (procedures ?? [])
    .filter((procedure) => procedure.status !== 'closed')
    // Primero los que tienen plazo más cercano y no están registrados.
    .sort(
      (a, b) =>
        Number(isProcedureLocked(a.status)) - Number(isProcedureLocked(b.status)) ||
        (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'),
    );
  const isNew = !isPending && (procedures ?? []).length === 0;

  return (
    <Stack gap="xl">
      <Greeting />

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        <ProfileCard />
        <DocumentsCard />
        <MeritsCard />
      </SimpleGrid>

      <Stack gap="sm">
        <Group justify="space-between" gap="sm">
          <Title order={3} fz="h4">
            Trámites en curso
          </Title>
          {active.length > 0 && (
            <Anchor component={Link} to="/tramites" size="sm">
              Ver todos los trámites
            </Anchor>
          )}
        </Group>
        {isPending ? (
          <Skeleton h={120} />
        ) : active.length > 0 ? (
          <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }}>
            {active.map((procedure) => (
              <ProcedureCard key={procedure.id} procedure={procedure} />
            ))}
          </SimpleGrid>
        ) : (
          <Text c="dimmed">No tienes trámites en curso.</Text>
        )}
      </Stack>

      <Stack gap="sm">
        <Title order={3} fz="h4">
          Empezar un trámite
        </Title>
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          {PROCEDURE_KINDS.map((kind) => (
            <Paper key={kind} withBorder p="lg">
              <Stack gap="xs" h="100%">
                <Group gap="xs">
                  <ProcedureKindBadge kind={kind} />
                  <Text fw={600}>{PROCEDURE_KIND_INFO[kind].label}</Text>
                </Group>
                <Text size="sm" style={{ flex: 1 }}>
                  {PROCEDURE_KIND_INFO[kind].description}
                </Text>
                <Button
                  component={Link}
                  to={`/tramites?nuevo=${kind}`}
                  variant="light"
                  leftSection={<IconPlus size={16} />}
                  style={{ alignSelf: 'flex-start' }}
                >
                  Empezar
                </Button>
              </Stack>
            </Paper>
          ))}
        </SimpleGrid>
      </Stack>

      {isNew && (
        <Stack gap="sm">
          <Title order={3} fz="h4">
            Cómo funciona
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 2, xl: 4 }} component="ol" p={0} m={0}>
            {STEPS.map(({ to, title, description, icon: Icon }, index) => (
              <Paper
                key={to}
                component="li"
                withBorder
                p="lg"
                style={{ listStyle: 'none', display: 'flex', flexDirection: 'column' }}
              >
                <Group gap="sm" wrap="nowrap" mb="sm">
                  <ThemeIcon size={40} radius="md" variant="light" aria-hidden>
                    <Icon size={24} stroke={1.75} />
                  </ThemeIcon>
                  <Text c="dimmed" fw={700} size="sm" tt="uppercase">
                    Paso {index + 1}
                  </Text>
                </Group>
                <Anchor component={Link} to={to} fw={700} fz="lg" mb={4}>
                  {title}
                </Anchor>
                <Text c="dimmed" size="sm">
                  {description}
                </Text>
              </Paper>
            ))}
          </SimpleGrid>
        </Stack>
      )}
    </Stack>
  );
}

function Greeting() {
  const { data: profile } = useProfile();
  return (
    <Stack gap={4}>
      <Title order={2}>{profile?.firstName ? `Hola, ${profile.firstName}` : 'Inicio'}</Title>
      <Text c="dimmed" maw={760}>
        DocUNEx prepara la documentación de tus trámites con la Universidad de Extremadura a partir
        de tus datos, méritos y documentos.
      </Text>
    </Stack>
  );
}

/** Tarjeta del resumen: icono, título, contenido y un enlace de acción. */
function SummaryCard({
  icon: Icon,
  title,
  children,
  action,
  to,
}: {
  icon: TablerIcon;
  title: string;
  children: ReactNode;
  action: string;
  to: string;
}) {
  return (
    <Paper withBorder p="lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <Group gap="sm" wrap="nowrap" mb="sm">
        <ThemeIcon size={40} radius="md" variant="light" aria-hidden>
          <Icon size={22} stroke={1.75} />
        </ThemeIcon>
        <Title order={3} fz="h4">
          {title}
        </Title>
      </Group>
      <Stack gap="xs" style={{ flex: 1 }}>
        {children}
      </Stack>
      <Button
        component={Link}
        to={to}
        variant="subtle"
        rightSection={<IconArrowRight size={16} />}
        mt="sm"
        px={0}
        style={{ alignSelf: 'flex-start' }}
      >
        {action}
      </Button>
    </Paper>
  );
}

function Done({ children }: { children: ReactNode }) {
  return (
    <Group gap={6} wrap="nowrap">
      <IconCircleCheck size={18} color="var(--mantine-color-green-filled)" aria-hidden />
      <Text size="sm">{children}</Text>
    </Group>
  );
}

function ProfileCard() {
  const { data: profile, isPending } = useProfile();
  if (isPending || !profile) {
    return (
      <SummaryCard icon={IconUser} title="Tu perfil" action="Ir al perfil" to="/perfil">
        <Skeleton h={40} />
      </SummaryCard>
    );
  }
  const { total, missing } = profileCompleteness(profile);
  const percent = Math.round(((total - missing.length) / total) * 100);
  const pending = pendingByTab(profile);
  const firstTab = (Object.keys(pending) as (keyof typeof pending)[]).find(
    (tab) => pending[tab].length > 0,
  );
  return (
    <SummaryCard
      icon={IconUser}
      title="Tu perfil"
      action={missing.length > 0 ? 'Completar el perfil' : 'Ir al perfil'}
      to={firstTab ? `/perfil?seccion=${PROFILE_TAB_PARAMS[firstTab]}` : '/perfil'}
    >
      {missing.length === 0 ? (
        <Done>Tiene todos los datos que piden los trámites.</Done>
      ) : (
        <>
          <Progress
            value={percent}
            size="lg"
            radius="xl"
            aria-label={`Perfil completo al ${percent} %`}
          />
          <Text size="sm">
            {percent} % completo ·{' '}
            {missing.length === 1 ? 'falta 1 dato' : `faltan ${missing.length} datos`}
          </Text>
        </>
      )}
    </SummaryCard>
  );
}

function DocumentsCard() {
  const { data: documents, isPending } = useDocuments();
  const toReview = documentsToReview(documents ?? []);
  const older = (documents ?? []).filter((document) => document.newerVersionId).length;
  const errors = (documents ?? []).filter((document) => document.status === 'error').length;
  return (
    <SummaryCard
      icon={IconFiles}
      title="Documentos"
      action={toReview.length > 0 ? 'Revisar' : 'Ir a documentos'}
      to={toReview.length > 0 ? '/documentos#revisar' : '/documentos'}
    >
      {isPending ? (
        <Skeleton h={40} />
      ) : (
        <>
          <Text size="sm">
            {documents?.length === 1
              ? '1 documento subido'
              : `${documents?.length ?? 0} documentos subidos`}
          </Text>
          {toReview.length > 0 && (
            <Group gap={6} wrap="nowrap">
              <IconSparkles size={18} color="var(--mantine-primary-color-filled)" aria-hidden />
              <Text size="sm" fw={600}>
                {toReview.length === 1
                  ? '1 documento por revisar'
                  : `${toReview.length} documentos por revisar`}
              </Text>
            </Group>
          )}
          {errors > 0 && (
            <Text size="sm" c="red">
              {errors === 1 ? '1 no se pudo procesar' : `${errors} no se pudieron procesar`}
            </Text>
          )}
          {older > 0 && (
            <Text size="sm" c="dimmed">
              {older === 1 ? '1 versión anterior' : `${older} versiones anteriores`} de otros
              documentos
            </Text>
          )}
          {toReview.length === 0 && errors === 0 && (documents?.length ?? 0) > 0 && (
            <Done>Todo revisado.</Done>
          )}
        </>
      )}
    </SummaryCard>
  );
}

function MeritsCard() {
  const { data: merits, isPending } = useMerits();
  return (
    <SummaryCard icon={IconAward} title="Méritos" action="Ir a méritos" to="/meritos">
      {isPending ? (
        <Skeleton h={40} />
      ) : (
        <Text size="sm">
          {merits?.length === 1
            ? '1 mérito registrado'
            : `${merits?.length ?? 0} méritos registrados`}
          . Solo se usan en las solicitudes de plaza.
        </Text>
      )}
    </SummaryCard>
  );
}
