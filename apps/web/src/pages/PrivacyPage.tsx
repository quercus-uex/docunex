import { Anchor, List, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useProviders } from '../auth/api';
import { AuthCard } from '../auth/AuthCard';
import { useSession } from '../auth/session';

/**
 * RESPONSABLE DEL TRATAMIENTO: pon aquí el nombre de quien gestiona esta instalación (persona,
 * servicio o entidad), p. ej. 'Servicio de Informática de la Universidad de Extremadura'. Mientras
 * sea `null`, el aviso habla de «el responsable de esta instalación de DocUNEx».
 */
const DATA_CONTROLLER: string | null = null;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap={6}>
      <Title order={2} fz="h4">
        {title}
      </Title>
      {children}
    </Stack>
  );
}

/** Aviso de privacidad: corto y en lenguaje llano. Público, como la página de inicio de sesión. */
export function PrivacyPage() {
  const { data: providers } = useProviders();
  const { data: user } = useSession();
  const contact = providers?.privacyContact ?? null;
  const controller = DATA_CONTROLLER ?? 'el responsable de esta instalación de DocUNEx';

  return (
    <AuthCard
      title="Privacidad"
      subtitle="Qué datos guarda DocUNEx, para qué y qué puedes hacer con ellos."
      width={760}
      privacyLink={false}
    >
      <Stack gap="lg">
        <Section title="Quién guarda tus datos">
          <Text>
            Tus datos los guarda {controller}, en su propio servidor. DocUNEx es un programa libre
            que cada organización instala y gestiona por su cuenta.
          </Text>
        </Section>

        <Section title="Qué datos guarda">
          <List spacing={4}>
            <List.Item>
              Tu correo y tu contraseña (guardada de forma que nadie puede leerla).
            </List.Item>
            <List.Item>
              Los datos de tu perfil: nombre, DNI, dirección, titulación, familia, Seguridad Social,
              cuenta bancaria e IRPF.
            </List.Item>
            <List.Item>Los documentos que subes, tus méritos, plazas y trámites.</List.Item>
            <List.Item>Los ficheros que DocUNEx genera para cada trámite.</List.Item>
          </List>
        </Section>

        <Section title="Para qué">
          <Text>
            Solo para preparar tus trámites: rellenar los impresos y montar los ficheros que
            presentas. No se usan para nada más, ni se analizan con fines comerciales.
          </Text>
        </Section>

        <Section title="Con quién se comparten">
          <Text>
            Con nadie. DocUNEx no envía nada a RedSara, a la universidad ni a terceros: eres tú
            quien descarga los ficheros y los registra. Solo usa una cookie técnica para mantener tu
            sesión abierta; no hay analítica ni publicidad.
          </Text>
        </Section>

        <Section title="Cuánto tiempo">
          <Text>
            Hasta que borres tu cuenta. Al borrarla se eliminan en el momento tus datos, tus
            documentos y los ficheros generados.
          </Text>
        </Section>

        <Section title="Tus derechos">
          <Text>
            Puedes consultar, corregir, descargar y borrar tus datos cuando quieras, desde la propia
            aplicación:
          </Text>
          <List spacing={4}>
            <List.Item>Corregirlos: en Perfil, Documentos y Méritos.</List.Item>
            <List.Item>
              Descargarlos todos o borrar la cuenta:{' '}
              {user ? (
                <Anchor component={Link} to="/cuenta">
                  Tu cuenta
                </Anchor>
              ) : (
                'en «Tu cuenta», desde el menú con tu correo'
              )}
              .
            </List.Item>
          </List>
          <Text>
            Para cualquier otra petición o duda, escribe a{' '}
            {contact ? <Anchor href={`mailto:${contact}`}>{contact}</Anchor> : controller}. Si crees
            que no se han respetado tus derechos, puedes reclamar ante la Agencia Española de
            Protección de Datos (
            <Anchor href="https://www.aepd.es" target="_blank" rel="noreferrer">
              aepd.es
            </Anchor>
            ).
          </Text>
        </Section>

        <Text ta="center" size="sm">
          <Anchor component={Link} to={user ? '/' : '/login'}>
            {user ? 'Volver a DocUNEx' : 'Volver a iniciar sesión'}
          </Anchor>
        </Text>
      </Stack>
    </AuthCard>
  );
}
