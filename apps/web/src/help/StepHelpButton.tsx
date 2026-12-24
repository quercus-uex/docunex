import { Anchor, Button, Drawer, Stack, Text } from '@mantine/core';
import { IconHelpCircle } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { HELP_SECTIONS, type HelpSectionId } from './faq';
import { FaqAccordion } from './HelpPage';

/**
 * Enlace discreto "Ayuda" de un paso del asistente: abre a un lado las preguntas de su sección, sin
 * salir del trámite.
 */
export function StepHelpButton({ sectionId }: { sectionId: HelpSectionId }) {
  const [opened, setOpened] = useState(false);
  const section = HELP_SECTIONS.find((candidate) => candidate.id === sectionId);
  if (!section) return null;
  return (
    <>
      <Button
        variant="subtle"
        color="gray"
        size="xs"
        leftSection={<IconHelpCircle size={16} />}
        onClick={() => setOpened(true)}
        aria-haspopup="dialog"
      >
        Ayuda
      </Button>
      <Drawer
        opened={opened}
        onClose={() => setOpened(false)}
        position="right"
        size="lg"
        title={
          <Text fw={700} fz="lg">
            Ayuda · {section.title}
          </Text>
        }
      >
        <Stack gap="md">
          <FaqAccordion section={section} />
          <Anchor component={Link} to={`/ayuda#${section.id}`} size="sm">
            Ver toda la ayuda
          </Anchor>
        </Stack>
      </Drawer>
    </>
  );
}
