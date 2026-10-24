import {
  AppShell,
  Badge,
  Box,
  Burger,
  Button,
  Group,
  Menu,
  NavLink,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconAward,
  IconBriefcase,
  IconChevronDown,
  IconFileStack,
  IconFiles,
  IconHome,
  IconLogout,
  IconSettings,
  IconStack2,
  IconUser,
  IconUserCircle,
} from '@tabler/icons-react';
import { Link, Outlet, useLocation } from 'react-router';
import { useLogout, useSession } from '../auth/session';
import { useDocuments } from '../documents/api';
import { documentsToReview } from '../documents/kinds';
import { useSuggestionNotifications } from '../documents/useSuggestionNotifications';
import { HelpMenu } from '../help/HelpMenu';

/** Navegación agrupada: lo que se rellena una vez y se reutiliza, y los trámites. */
const NAV_GROUPS = [
  { label: null, items: [{ to: '/', label: 'Inicio', icon: IconHome }] },
  {
    label: 'Tus datos',
    items: [
      { to: '/perfil', label: 'Perfil', icon: IconUser },
      { to: '/documentos', label: 'Documentos', icon: IconFiles },
      { to: '/meritos', label: 'Méritos', icon: IconAward },
    ],
  },
  {
    label: 'Trámites',
    items: [
      { to: '/tramites', label: 'Mis trámites', icon: IconStack2 },
      { to: '/plazas', label: 'Plazas', icon: IconBriefcase },
    ],
  },
];

/**
 * Ancho máximo del contenido. Antes cada página se limitaba a 720–960 px y en un monitor grande
 * ocupaba una franja estrecha; ahora el contenido aprovecha el ancho disponible hasta este límite
 * (en `rem`, así que crece con el tamaño de letra).
 */
const CONTENT_MAX_WIDTH = 1600;

function isActive(pathname: string, to: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

export function AppLayout() {
  const [opened, { toggle, close }] = useDisclosure();
  const { pathname } = useLocation();
  const { data: user } = useSession();
  const logout = useLogout();
  const { data: documents = [] } = useDocuments();
  const toReview = documentsToReview(documents).length;
  // Avisa cuando un documento recién subido tiene una propuesta que revisar.
  useSuggestionNotifications();
  const badges: Record<string, { count: number; label: string } | undefined> = {
    '/documentos':
      toReview > 0
        ? {
            count: toReview,
            label:
              toReview === 1 ? '1 documento por revisar' : `${toReview} documentos por revisar`,
          }
        : undefined,
  };

  return (
    <AppShell
      header={{ height: 68 }}
      navbar={{ width: 272, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding={{ base: 'md', md: 'xl' }}
    >
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <AppShell.Header>
        <Group h="100%" px={{ base: 'sm', sm: 'lg' }} justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              aria-label={opened ? 'Cerrar el menú' : 'Abrir el menú'}
              aria-expanded={opened}
              aria-controls="navegacion-principal"
            />
            <Group
              renderRoot={(props) => <Link to="/" {...props} />}
              gap="sm"
              wrap="nowrap"
              c="inherit"
              style={{ textDecoration: 'none' }}
            >
              <ThemeIcon size="lg" radius="md" aria-hidden>
                <IconFileStack size={22} />
              </ThemeIcon>
              <Box>
                <Title order={1} fz="h3" lh={1.1}>
                  DocUNEx
                </Title>
                <Text size="xs" c="dimmed" visibleFrom="md" lh={1.3}>
                  Trámites del personal investigador · Universidad de Extremadura
                </Text>
              </Box>
            </Group>
          </Group>
          <Group gap="sm" wrap="nowrap">
            <HelpMenu />
            <UserMenu email={user?.email ?? ''} onLogout={() => logout.mutate()} />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm" id="navegacion-principal" aria-label="Navegación principal">
        <Stack gap="md">
          {NAV_GROUPS.map((group) => (
            <Stack key={group.label ?? 'inicio'} gap={4}>
              {group.label && (
                <Text size="xs" fw={700} c="dimmed" tt="uppercase" px="sm">
                  {group.label}
                </Text>
              )}
              {group.items.map(({ to, label, icon: Icon }) => {
                const active = isActive(pathname, to);
                const badge = badges[to];
                return (
                  <NavLink
                    key={to}
                    component={Link}
                    to={to}
                    label={label}
                    leftSection={<Icon size={22} stroke={1.75} aria-hidden />}
                    rightSection={
                      badge && (
                        <Badge size="md" circle aria-label={badge.label} title={badge.label}>
                          {badge.count}
                        </Badge>
                      )
                    }
                    active={active}
                    aria-current={active ? 'page' : undefined}
                    onClick={close}
                  />
                );
              })}
            </Stack>
          ))}
        </Stack>
      </AppShell.Navbar>

      <AppShell.Main id="contenido" tabIndex={-1} style={{ outline: 'none' }}>
        <Box maw={CONTENT_MAX_WIDTH} mx="auto">
          <Outlet />
        </Box>
      </AppShell.Main>
    </AppShell>
  );
}

/** Menú del usuario en la cabecera: su cuenta y cerrar la sesión. */
function UserMenu({ email, onLogout }: { email: string; onLogout: () => void }) {
  return (
    <Menu position="bottom-end" shadow="md" width={260}>
      <Menu.Target>
        <Button
          variant="default"
          leftSection={<IconUserCircle size={20} aria-hidden />}
          rightSection={<IconChevronDown size={16} aria-hidden />}
          aria-label={`Tu cuenta (${email})`}
          maw={{ base: 'auto', sm: 340 }}
        >
          <Box
            component="span"
            visibleFrom="sm"
            style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {email}
          </Box>
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label hiddenFrom="sm">{email}</Menu.Label>
        <Menu.Item component={Link} to="/cuenta" leftSection={<IconSettings size={18} />}>
          Tu cuenta
        </Menu.Item>
        <Menu.Item leftSection={<IconLogout size={18} />} onClick={onLogout}>
          Cerrar sesión
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
