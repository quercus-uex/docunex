import { Center, Image } from '@mantine/core';
import { IconFileText, IconPhoto } from '@tabler/icons-react';
import { useEffect, useState } from 'react';

/**
 * URL temporal para mostrar una imagen elegida, que se libera al cambiar de fichero o desmontarse.
 * Se crea en el efecto (y no al pintar) para poder liberarla siempre.
 */
function useObjectUrl(file: File, enabled: boolean): string | null {
  const [entry, setEntry] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const url = URL.createObjectURL(file);
    let active = true;
    void Promise.resolve().then(() => active && setEntry({ file, url }));
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [file, enabled]);
  return enabled && entry?.file === file ? entry.url : null;
}

/**
 * Miniatura de un fichero elegido para subir: la imagen si el navegador sabe mostrarla y, si no (un
 * PDF, un TIFF), un icono.
 */
export function FileThumbnail({ file, size = 56 }: { file: File; size?: number }) {
  const image = file.type.startsWith('image/');
  const url = useObjectUrl(file, image);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (url && url !== failedUrl) {
    return (
      <Image
        src={url}
        alt=""
        w={size}
        h={size}
        fit="cover"
        radius="sm"
        style={{ flexShrink: 0 }}
        onError={() => setFailedUrl(url)}
      />
    );
  }
  const Icon = image ? IconPhoto : IconFileText;
  return (
    <Center
      w={size}
      h={size}
      bg="var(--mantine-color-default-hover)"
      style={{ flexShrink: 0, borderRadius: 'var(--mantine-radius-sm)' }}
      aria-hidden
    >
      <Icon size={size / 2} stroke={1.5} color="var(--mantine-color-dimmed)" />
    </Center>
  );
}
