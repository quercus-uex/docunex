import { Accordion, Anchor, Group, Stack, Text, Title } from '@mantine/core';
import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { HELP_SECTIONS, type HelpSection } from './faq';

/** Preguntas de una sección, en acordeón: solo se abre la que interesa. */
export function FaqAccordion({ section }: { section: HelpSection }) {
  return (
    <Accordion variant="separated" radius="md" multiple>
      {section.items.map((item) => (
        <Accordion.Item key={item.id} value={item.id}>
          <Accordion.Control>
            <Text fw={600}>{item.question}</Text>
          </Accordion.Control>
          <Accordion.Panel>{item.answer}</Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion>
  );
}

/** `/ayuda`: preguntas frecuentes agrupadas. `/ayuda#documentos` lleva a una sección. */
export function HelpPage() {
  const { hash } = useLocation();
  const target = decodeURIComponent(hash.slice(1));

  useEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
  }, [target]);

  return (
    <Stack gap="xl" maw={900}>
      <Stack gap={4}>
        <Title order={2}>Ayuda</Title>
        <Text c="dimmed">
          Respuestas cortas a las dudas más habituales. Si no encuentras la tuya, escríbenos desde
          «¿Algo no funciona?», en el menú Ayuda de arriba.
        </Text>
        <Group gap="md" mt="xs" component="nav" aria-label="Secciones de la ayuda">
          {HELP_SECTIONS.map((section) => (
            <Anchor key={section.id} href={`#${section.id}`} size="sm">
              {section.title}
            </Anchor>
          ))}
        </Group>
      </Stack>
      {HELP_SECTIONS.map((section) => (
        <Stack
          key={section.id}
          id={section.id}
          gap="sm"
          component="section"
          style={{ scrollMarginTop: 'calc(var(--app-shell-header-height, 68px) + 16px)' }}
        >
          <Title order={3} fz="h4">
            {section.title}
          </Title>
          <FaqAccordion section={section} />
        </Stack>
      ))}
    </Stack>
  );
}
