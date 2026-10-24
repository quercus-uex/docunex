import {
  type DocumentDto,
  type DocumentKind,
  documentDate,
  formatSocialSecurityNumber,
  normalizeDni,
  normalizeSocialSecurityNumber,
  type ProfileInput,
} from '@docunex/shared';
import { Anchor, Group, Text } from '@mantine/core';
import { IconBulb } from '@tabler/icons-react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useDocuments } from '../documents/api';

type DetectedField = 'dni' | 'socialSecurityNumber';

/**
 * Tipos de documento de los que se fía cada dato: un contrato o un libro de familia también llevan
 * DNI, pero pueden ser de otra persona (el representante de la empresa, el cónyuge…).
 */
const SOURCE_KINDS: Record<DetectedField, readonly DocumentKind[]> = {
  dni: ['identity', 'nie', 'passport', 'residence_permit'],
  socialSecurityNumber: ['social_security', 'work_history'],
};

function detectedValue(document: DocumentDto, field: DetectedField): string | null {
  if (!SOURCE_KINDS[field].includes(document.suggestion?.kind ?? document.kind)) return null;
  const { detected } = document;
  return (field === 'dni' ? detected.idNumber : detected.socialSecurityNumber) ?? null;
}

/**
 * Propone el valor encontrado en el documento más reciente que lo contiene, si no coincide con el del
 * perfil. Nunca cambia el campo por sí solo: el usuario pulsa «Usar».
 */
export function DetectedSuggestion({ field }: { field: DetectedField }) {
  const { data: documents = [] } = useDocuments();
  const { control, setValue } = useFormContext<ProfileInput>();
  const current = useWatch({ control, name: field }) ?? '';
  const normalize = field === 'dni' ? normalizeDni : normalizeSocialSecurityNumber;

  const source = documents
    .filter(
      (document) =>
        document.status === 'ready' &&
        !document.newerVersionId &&
        detectedValue(document, field) !== null,
    )
    .sort((a, b) => documentDate(b).localeCompare(documentDate(a)))[0];
  const found = source && detectedValue(source, field);
  if (!source || !found || normalize(found) === normalize(current)) return null;

  const shown = field === 'dni' ? found : formatSocialSecurityNumber(found);
  return (
    <Group gap={6} wrap="nowrap" align="flex-start" mt={4}>
      <IconBulb
        size={18}
        color="var(--mantine-color-yellow-filled)"
        style={{ flexShrink: 0, marginTop: 2 }}
        aria-hidden
      />
      <Text size="sm">
        Lo hemos encontrado en «{source.name}»: <strong>{shown}</strong> ·{' '}
        <Anchor
          component="button"
          type="button"
          size="sm"
          fw={600}
          onClick={() => setValue(field, found, { shouldDirty: true, shouldValidate: true })}
        >
          Usar
        </Anchor>
      </Text>
    </Group>
  );
}
