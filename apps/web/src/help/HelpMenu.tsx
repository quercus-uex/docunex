import { Button, Menu } from '@mantine/core';
import { IconHelpCircle, IconMessageReport, IconQuestionMark } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { FeedbackModal } from './FeedbackModal';

/** Menú "Ayuda" de la cabecera: las preguntas frecuentes y "¿Algo no funciona?". */
export function HelpMenu() {
  const [feedback, setFeedback] = useState(false);
  return (
    <>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <Button variant="subtle" color="gray" leftSection={<IconHelpCircle size={20} />} px="xs">
            Ayuda
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item component={Link} to="/ayuda" leftSection={<IconQuestionMark size={16} />}>
            Preguntas frecuentes
          </Menu.Item>
          <Menu.Item
            leftSection={<IconMessageReport size={16} />}
            onClick={() => setFeedback(true)}
          >
            ¿Algo no funciona?
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <FeedbackModal opened={feedback} onClose={() => setFeedback(false)} />
    </>
  );
}
