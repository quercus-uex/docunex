import {
  formatDocCode,
  PACKAGE_FILE_ROLE_LABELS,
  type PackageDto,
  type PackageFileDto,
  type PackageSummaryDto,
  type ProcedureKind,
} from '@docunex/shared';
import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import {
  IconDownload,
  IconFileZip,
  IconPaperclip,
  IconPencilOff,
  IconSignature,
} from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { formatBytes, formatMegabytes } from '../../utils/format';
import { packageFileUrl, packageZipUrl } from '../api';
import { SizeBudget } from '../SizeBudget';

const ROLE_STYLE: Record<PackageFileDto['role'], { color: string; icon: ReactNode }> = {
  main: { color: 'blue', icon: <IconSignature size={18} /> },
  signed: { color: 'blue', icon: <IconSignature size={18} /> },
  unsigned: { color: 'orange', icon: <IconPencilOff size={18} /> },
  original: { color: 'teal', icon: <IconPaperclip size={18} /> },
};

/** Ficheros del expediente, cada uno con lo que hay que hacer con él, y su descarga. */
export function PackageFiles({
  pkg,
}: {
  pkg: Pick<PackageSummaryDto, 'id' | 'version' | 'files' | 'size'>;
}) {
  const multiple = pkg.files.length > 1;
  return (
    <Stack gap="sm">
      {pkg.files.map((file) => (
        <PackageFileRow key={file.index} packageId={pkg.id} file={file} />
      ))}
      {multiple && (
        <Group justify="space-between" gap="sm">
          <Text size="sm" c="dimmed">
            {pkg.files.length} ficheros · {formatMegabytes(pkg.size ?? 0)} en total
          </Text>
          <Button
            component="a"
            href={packageZipUrl(pkg.id)}
            download
            leftSection={<IconFileZip size={16} />}
          >
            Descargar todo (ZIP)
          </Button>
        </Group>
      )}
    </Stack>
  );
}

function PackageFileRow({ packageId, file }: { packageId: string; file: PackageFileDto }) {
  const { color, icon } = ROLE_STYLE[file.role];
  return (
    <Paper withBorder radius="md" px="sm" py="xs">
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
          <ThemeIcon variant="light" color={color} radius="md" size={36} aria-hidden>
            {icon}
          </ThemeIcon>
          <div style={{ minWidth: 0 }}>
            <Anchor
              href={packageFileUrl(packageId, file.index)}
              target="_blank"
              size="sm"
              fw={500}
              underline="hover"
              style={{ overflowWrap: 'anywhere' }}
            >
              {file.filename}
            </Anchor>
            <Text size="xs" c={color} fw={600}>
              {PACKAGE_FILE_ROLE_LABELS[file.role]}
              <Text span size="xs" c="dimmed" fw={400}>
                {' '}
                · {file.pageCount} {file.pageCount === 1 ? 'página' : 'páginas'} ·{' '}
                {formatMegabytes(file.size)}
              </Text>
            </Text>
          </div>
        </Group>
        <Button
          component="a"
          href={packageFileUrl(packageId, file.index)}
          download
          variant="default"
          size="xs"
          leftSection={<IconDownload size={14} />}
          aria-label={`Descargar ${file.filename}`}
          visibleFrom="sm"
        >
          Descargar
        </Button>
        <ActionIcon
          component="a"
          href={packageFileUrl(packageId, file.index)}
          download
          variant="default"
          size="lg"
          aria-label={`Descargar ${file.filename}`}
          hiddenFrom="sm"
        >
          <IconDownload size={18} />
        </ActionIcon>
      </Group>
    </Paper>
  );
}

/** Detalle del expediente generado: visor, tamaño, estructura y numeración. */
export function PackageDetails({ pkg, kind }: { pkg: PackageDto; kind: ProcedureKind }) {
  const [shown, setShown] = useState('0');
  const multiple = pkg.files.length > 1;
  return (
    <Stack gap="md">
      {multiple && (
        <SegmentedControl
          value={shown}
          onChange={setShown}
          data={pkg.files.map((file) => ({
            value: String(file.index),
            label: `${file.index + 1}. ${file.role === 'original' ? 'Original' : file.role === 'unsigned' ? 'Declaración' : 'Solicitud'}`,
          }))}
          aria-label="Fichero que se muestra"
          style={{ alignSelf: 'flex-start', maxWidth: '100%', overflowX: 'auto' }}
        />
      )}
      <iframe
        key={shown}
        src={packageFileUrl(pkg.id, Number(shown))}
        title="Expediente"
        style={{
          width: '100%',
          height: '75vh',
          border: '1px solid var(--mantine-color-default-border)',
          borderRadius: 'var(--mantine-radius-md)',
        }}
      />

      {kind === 'pci_application' && (
        <SizeBudget
          size={pkg.size ?? 0}
          estimate={false}
          documents={[...pkg.documents].sort((a, b) => b.size - a.size).slice(0, 5)}
        />
      )}

      <Title order={4} fz="md">
        {kind === 'pci_application' ? 'Estructura' : 'Contenido del fichero 1'}
      </Title>
      <Table.ScrollContainer minWidth={320}>
        <Table verticalSpacing={4} fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{kind === 'pci_application' ? 'Bloque' : 'Parte'}</Table.Th>
              <Table.Th>Páginas</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {pkg.layout.map((block) => (
              <Table.Tr key={block.number}>
                <Table.Td>
                  <Anchor
                    href={`${packageFileUrl(pkg.id)}#page=${block.startPage}`}
                    target="_blank"
                    size="sm"
                  >
                    {block.number}. {block.title}
                  </Anchor>
                </Table.Td>
                <Table.Td>
                  {block.startPage}–{block.endPage}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      {pkg.documents.length > 0 && (
        <>
          <Title order={4} fz="md">
            Numeración
          </Title>
          <Table.ScrollContainer minWidth={560}>
            <Table verticalSpacing={4} striped fz="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Código</Table.Th>
                  <Table.Th>Documento</Table.Th>
                  <Table.Th>Bloque</Table.Th>
                  <Table.Th ta="right">Página</Table.Th>
                  <Table.Th ta="right">Páginas</Table.Th>
                  <Table.Th ta="right">Tamaño</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {pkg.documents.map((document) => (
                  <Table.Tr key={document.code}>
                    <Table.Td fw={600}>
                      <Anchor
                        href={`${packageFileUrl(pkg.id)}#page=${document.startPage}`}
                        target="_blank"
                        size="sm"
                      >
                        {formatDocCode(document.code)}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>
                      {document.name}
                      {document.detail && (
                        <Text size="xs" c="dimmed">
                          {document.detail}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Badge
                        variant="light"
                        size="sm"
                        color={document.block === 5 ? 'grape' : 'blue'}
                      >
                        {document.block === 5 ? 'Requisitos' : 'Méritos'}
                      </Badge>
                    </Table.Td>
                    <Table.Td ta="right">{document.startPage}</Table.Td>
                    <Table.Td ta="right">{document.pageCount}</Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                      {formatBytes(document.size)}
                      {document.originalSize !== null && (
                        <Text size="xs" c="dimmed">
                          recomprimido (antes {formatMegabytes(document.originalSize)})
                        </Text>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </>
      )}
      <Text size="sm" c="dimmed">
        {kind === 'pci_application'
          ? 'Al unir los justificantes, las firmas digitales que llevaran incrustadas dejan de poder verificarse; los códigos CSV impresos en sus páginas siguen sirviendo.'
          : 'Las copias que van dentro de la solicitud pierden la firma digital que llevaran (el CSV impreso sigue valiendo); por eso los documentos electrónicos originales van en su propio fichero, sin tocar.'}
      </Text>
    </Stack>
  );
}
