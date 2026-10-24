import { FEEDBACK_MAX_LENGTH } from '@docunex/shared';
import { Button, Checkbox, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { useSession } from '../auth/session';
import { APP_VERSION, useSendFeedback } from './api';

/**
 * "¿Algo no funciona?": un mensaje libre. Se adjuntan la página, la versión y el navegador, y se le
 * dice al usuario.
 */
export function FeedbackModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { pathname } = useLocation();
  const { data: user } = useSession();
  const send = useSendFeedback();
  const [message, setMessage] = useState('');
  const [contactOk, setContactOk] = useState(false);
  const empty = message.trim().length === 0;

  const close = () => {
    send.reset();
    onClose();
  };
  const submit = () =>
    send.mutate(
      { message, route: pathname, appVersion: APP_VERSION, contactOk },
      {
        onSuccess: () => {
          notifications.show({
            color: 'green',
            title: 'Gracias por avisarnos',
            message: contactOk
              ? 'Lo revisaremos y, si hace falta, te escribiremos.'
              : 'Lo revisaremos lo antes posible.',
          });
          setMessage('');
          setContactOk(false);
          close();
        },
      },
    );

  return (
    <Modal opened={opened} onClose={close} title="¿Algo no funciona?" size="lg">
      <Stack>
        <Textarea
          label="Cuéntanos qué ha pasado"
          description="Qué intentabas hacer y qué ha ocurrido. No incluyas contraseñas."
          autosize
          minRows={4}
          maxRows={12}
          maxLength={FEEDBACK_MAX_LENGTH}
          value={message}
          onChange={(event) => setMessage(event.currentTarget.value)}
          error={send.error?.message}
          data-autofocus
        />
        <Checkbox
          label={
            user?.email
              ? `Podéis escribirme a mi correo (${user.email})`
              : 'Podéis escribirme a mi correo'
          }
          checked={contactOk}
          onChange={(event) => setContactOk(event.currentTarget.checked)}
        />
        <Text size="xs" c="dimmed">
          Se envía también la página en la que estás ({pathname}),
          {APP_VERSION ? ` la versión de DocUNEx (${APP_VERSION})` : ' la versión de DocUNEx'} y el
          navegador que usas, para ayudarnos a encontrar el problema.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>
            Cancelar
          </Button>
          <Button disabled={empty} loading={send.isPending} onClick={submit}>
            Enviar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
