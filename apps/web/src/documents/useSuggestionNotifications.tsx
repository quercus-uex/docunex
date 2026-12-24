import { DOCUMENT_KIND_LABELS } from '@docunex/shared';
import { Anchor, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useDocuments } from './api';

const NOTIFICATION_ID = 'document-suggestions';

/**
 * Cuando un documento recién subido termina de procesarse y DocUNEx propone su tipo o sus datos,
 * avisa con una notificación discreta que lleva al panel de revisión. Se usa una vez, en el layout.
 */
export function useSuggestionNotifications() {
  const { data: documents } = useDocuments();
  const navigate = useNavigate();
  // Documentos vistos procesándose: solo se avisa de los que terminan mientras la app está abierta.
  const processing = useRef(new Set<string>());

  useEffect(() => {
    if (!documents) return;
    const finished = documents.filter(
      (document) => document.status !== 'processing' && processing.current.has(document.id),
    );
    for (const document of documents) {
      if (document.status === 'processing') processing.current.add(document.id);
      else processing.current.delete(document.id);
    }
    const suggested = finished.filter((document) => document.suggestion != null);
    if (suggested.length === 0) return;

    const [first] = suggested;
    const kind = first?.suggestion?.kind;
    const message =
      suggested.length === 1 && first
        ? kind
          ? `Creemos que «${first.name}» es ${DOCUMENT_KIND_LABELS[kind]}.`
          : `Tenemos una propuesta para «${first.name}».`
        : `Tenemos propuestas para ${suggested.length} documentos.`;
    notifications.show({
      id: NOTIFICATION_ID,
      color: 'blue',
      title: 'Documentos por revisar',
      autoClose: 10_000,
      message: (
        <Text size="sm">
          {message}{' '}
          <Anchor
            component="button"
            type="button"
            size="sm"
            fw={600}
            onClick={() => {
              notifications.hide(NOTIFICATION_ID);
              void navigate('/documentos#revisar');
            }}
          >
            Revisar
          </Anchor>
        </Text>
      ),
    });
  }, [documents, navigate]);
}
