import type { DocumentKind } from '@docunex/shared';
import { notifications } from '@mantine/notifications';
import { type ReactNode, useState } from 'react';
import { type UploadInput, useUploadDocuments } from './api';
import { CombineChoiceModal } from './CombineChoiceModal';
import { asksToCombine, isMultiPageKind } from './files';
import { notifyUploadResults } from './uploadNotifications';

export interface DocumentUpload {
  /**
   * Sube los ficheros elegidos. Si son varios y alguno es una imagen (o el tipo suele tener varias
   * páginas), antes pregunta si son un documento o varios.
   */
  start: (files: File[]) => void;
  /** Sube sin preguntar. Resuelve `true` si la subida ha ido bien. */
  send: (input: Omit<UploadInput, 'kind'>) => Promise<boolean>;
  isPending: boolean;
  /** El diálogo de la pregunta: hay que pintarlo junto al botón o la zona de subida. */
  modal: ReactNode;
}

/**
 * Subida de documentos con la pregunta «¿un documento o varios?» y los avisos del resultado.
 * `onUploaded` recibe los ids de los documentos subidos (o que ya estaban subidos).
 */
export function useDocumentUpload({
  kind,
  onUploaded,
}: {
  kind?: DocumentKind;
  onUploaded?: (ids: string[]) => void;
} = {}): DocumentUpload {
  const upload = useUploadDocuments();
  const [choosing, setChoosing] = useState<File[] | null>(null);

  const send = async (input: Omit<UploadInput, 'kind'>): Promise<boolean> => {
    try {
      const results = await upload.mutateAsync({ ...input, kind });
      notifyUploadResults(results);
      onUploaded?.(
        results.flatMap((result) => (result.status === 'rejected' ? [] : [result.document.id])),
      );
      return results.some((result) => result.status !== 'rejected');
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'No se pudo subir',
        message: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  };

  const start = (files: File[]) => {
    if (files.length === 0) return;
    if (asksToCombine(files, kind)) setChoosing(files);
    else void send({ files });
  };

  const modal = (
    <CombineChoiceModal
      files={choosing}
      defaultCombine={isMultiPageKind(kind)}
      onClose={() => setChoosing(null)}
      onChoose={(files, combine) => {
        setChoosing(null);
        void send({ files, combine });
      }}
    />
  );

  return { start, send, isPending: upload.isPending, modal };
}
