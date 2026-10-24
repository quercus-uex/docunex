import {
  CONTRACT_FORM_INFO,
  type ContractForm,
  type ContractSlotDocuments,
  contractContext,
  contractRequirements,
  EMPTY_PROFILE_DATA,
  type ProcedureDto,
  type ProcedureDtoOf,
} from '@docunex/shared';
import { buildContractForms } from '@docunex/templates';
import {
  Badge,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  UnstyledButton,
} from '@mantine/core';
import { IconEye, IconFileText } from '@tabler/icons-react';
import { lazy, useMemo, useState } from 'react';
import { useDocuments } from '../../documents/api';
import { useMerits } from '../../merits/api';
import { PreviewDrawer } from '../../previews/PreviewDrawer';
import { useProfile } from '../../profile/api';

const ContractFormPreview = lazy(() => import('../../previews/ContractFormPreview'));
const AnnexPreview = lazy(() => import('../../previews/AnnexPreview'));
const CvPreview = lazy(() => import('../../previews/CvPreview'));

/** Vistas previas de lo que genera DocUNEx con los datos actuales: tarjetas que abren el PDF. */
export function Previews({ procedure }: { procedure: ProcedureDto }) {
  return procedure.kind === 'contract_formalization' ? (
    <ContractPreviews procedure={procedure} />
  ) : (
    <PciPreviews procedure={procedure} />
  );
}

function PreviewCard({
  title,
  badge,
  onOpen,
}: {
  title: string;
  badge?: string;
  onOpen: () => void;
}) {
  return (
    <UnstyledButton onClick={onOpen} aria-label={`Vista previa: ${title}`} h="100%">
      <Paper withBorder radius="lg" p="md" h="100%">
        <Group wrap="nowrap" align="flex-start" gap="sm">
          <ThemeIcon variant="light" radius="md" size={36} aria-hidden>
            <IconFileText size={20} />
          </ThemeIcon>
          <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
            <Text size="sm" fw={600}>
              {title}
            </Text>
            <Group gap={6}>
              <Group gap={4} c="var(--mantine-primary-color-filled)">
                <IconEye size={14} aria-hidden />
                <Text size="xs" inherit>
                  Vista previa
                </Text>
              </Group>
              {badge && (
                <Badge variant="light" color="orange" size="sm">
                  {badge}
                </Badge>
              )}
            </Group>
          </Stack>
        </Group>
      </Paper>
    </UnstyledButton>
  );
}

function ContractPreviews({ procedure }: { procedure: ProcedureDtoOf<'contract_formalization'> }) {
  const { data: profile } = useProfile();
  const { data: documents = [] } = useDocuments();
  const [previewing, setPreviewing] = useState<ContractForm | null>(null);

  const forms = useMemo(() => {
    const byId = new Map(documents.map((document) => [document.id, document]));
    const slotDocuments: ContractSlotDocuments = Object.fromEntries(
      Object.entries(procedure.documents).map(([slot, ids]) => [
        slot,
        (ids ?? []).flatMap((id) => {
          const document = byId.get(id);
          return document
            ? [
                {
                  id,
                  name: document.name,
                  originalIsPdf: document.originalMime === 'application/pdf',
                },
              ]
            : [];
        }),
      ]),
    );
    return buildContractForms({
      profile: profile ?? EMPTY_PROFILE_DATA,
      position: procedure.position,
      data: procedure.data,
      date: procedure.date,
      documents: slotDocuments,
    });
  }, [profile, documents, procedure]);

  const required = contractRequirements(
    contractContext({ data: procedure.data, profile: profile ?? EMPTY_PROFILE_DATA }),
  ).flatMap((requirement) => (requirement.type === 'form' ? [requirement.form] : []));

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="sm">
        {required.map((form) => (
          <PreviewCard
            key={form}
            title={CONTRACT_FORM_INFO[form].title}
            badge={CONTRACT_FORM_INFO[form].signed ? undefined : 'Sin firmar'}
            onOpen={() => setPreviewing(form)}
          />
        ))}
      </SimpleGrid>
      <PreviewDrawer
        opened={previewing !== null}
        onClose={() => setPreviewing(null)}
        title={previewing ? CONTRACT_FORM_INFO[previewing].title : ''}
      >
        {previewing && (
          <ContractFormPreview
            key={previewing}
            form={previewing}
            forms={forms}
            fileName={`${CONTRACT_FORM_INFO[previewing].title}.pdf`}
          />
        )}
      </PreviewDrawer>
    </>
  );
}

const PCI_PREVIEWS = {
  annex: 'Solicitud (Anexo III)',
  cv: 'Currículum vitae',
} as const;

function PciPreviews({ procedure }: { procedure: ProcedureDtoOf<'pci_application'> }) {
  const { data: profile } = useProfile();
  const { data: merits = [] } = useMerits();
  const [previewing, setPreviewing] = useState<keyof typeof PCI_PREVIEWS | null>(null);
  const selected = useMemo(() => {
    const byId = new Map(merits.map((merit) => [merit.id, merit]));
    return procedure.meritIds.flatMap((id) => byId.get(id) ?? []);
  }, [merits, procedure.meritIds]);

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="sm">
        {(Object.keys(PCI_PREVIEWS) as (keyof typeof PCI_PREVIEWS)[]).map((key) => (
          <PreviewCard key={key} title={PCI_PREVIEWS[key]} onOpen={() => setPreviewing(key)} />
        ))}
      </SimpleGrid>
      <PreviewDrawer
        opened={previewing !== null}
        onClose={() => setPreviewing(null)}
        title={previewing ? PCI_PREVIEWS[previewing] : ''}
      >
        {previewing === 'annex' && profile && (
          <AnnexPreview
            values={profile}
            positionCode={procedure.position.code}
            resolutionDate={procedure.position.resolutionDate}
            date={procedure.date}
          />
        )}
        {previewing === 'cv' && (
          <CvPreview
            merits={selected}
            profile={profile}
            positionCode={procedure.position.code}
            date={procedure.date}
          />
        )}
      </PreviewDrawer>
    </>
  );
}
