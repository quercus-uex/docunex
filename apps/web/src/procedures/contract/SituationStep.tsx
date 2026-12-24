import {
  CITIZENSHIP_LABELS,
  CONTRACT_INFO_URL,
  CONTRACT_TYPE_LABELS,
  CONTRACT_TYPES,
  type ContractData,
  contractDataSchema,
  type ContractType,
  MEDICAL_APPOINTMENT_URLS,
  type ProcedureDtoOf,
} from '@docunex/shared';
import {
  Anchor,
  Group,
  Paper,
  Radio,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconArrowRight, IconExternalLink } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { useProfile } from '../../profile/api';
import type { StepProps } from '../kinds';
import { PositionCard } from '../PositionCard';
import { SaveIndicator } from '../SaveIndicator';
import { Disclosure, StepFooter, StepIntro } from '../ui';
import { useAutoSave } from '../useAutoSave';
import { useSaveContractData } from './useSaveContractData';

type ContractProcedure = ProcedureDtoOf<'contract_formalization'>;

/** Datos del trámite que se editan en este paso (el plazo y la firma se editan en otros). */
type Answers = Pick<
  ContractData,
  | 'contractType'
  | 'category'
  | 'medicalStatus'
  | 'degreeProof'
  | 'foreignDegree'
  | 'previousPublicEmployment'
  | 'otherActivity'
>;

function toAnswers(data: ContractData): Answers {
  const {
    contractType,
    category,
    medicalStatus,
    degreeProof,
    foreignDegree,
    previousPublicEmployment,
    otherActivity,
  } = data;
  return {
    contractType,
    category,
    medicalStatus,
    degreeProof,
    foreignDegree,
    previousPublicEmployment,
    otherActivity,
  };
}

/** ① La plaza y unas pocas preguntas sí/no que deciden qué documentos hay que aportar. */
export function SituationStep({ procedure, locked, onNext }: StepProps<ContractProcedure>) {
  const { data: profile } = useProfile();
  const { save } = useSaveContractData(procedure);
  const [answers, setAnswers] = useState(() => toAnswers(procedure.data));
  const state = useAutoSave(answers, async (next) => {
    const parsed = contractDataSchema.safeParse({ ...procedure.data, ...next });
    if (!parsed.success) throw new Error('Datos incompletos');
    return save(toAnswers(parsed.data));
  });
  const [activityTouched, setActivityTouched] = useState(false);
  const set = (patch: Partial<Answers>) => setAnswers((current) => ({ ...current, ...patch }));

  const changeContractType = (type: ContractType) => {
    const { category } = answers;
    // Si la categoría era la propuesta para el tipo anterior, se cambia con él.
    const keepCategory = category && !Object.values(CONTRACT_TYPE_LABELS).includes(category);
    set({ contractType: type, ...(keepCategory ? {} : { category: CONTRACT_TYPE_LABELS[type] }) });
  };

  const citizenship = profile?.citizenship ?? null;
  const activity = answers.otherActivity;
  const positionGaps = (
    [
      ['área de conocimiento', procedure.position.area],
      ['departamento', procedure.position.department],
      ['centro', procedure.position.center],
    ] as const
  ).flatMap(([label, value]) => (value ? [] : [label]));

  return (
    <Stack gap="lg">
      <StepIntro>
        Contesta estas preguntas: según tus respuestas te pediremos unos documentos u otros.{' '}
        <Anchor href={CONTRACT_INFO_URL} target="_blank" rel="noreferrer" inherit>
          Instrucciones oficiales
        </Anchor>
        .
      </StepIntro>

      <PositionCard
        procedure={procedure}
        locked={locked}
        missing={positionGaps}
        details={
          <Text size="sm" c={answers.category ? 'dimmed' : 'red'}>
            Categoría: {answers.category || 'sin indicar'}
          </Text>
        }
      >
        <TextInput
          label="Categoría de la plaza"
          description="Tal como figura en la convocatoria. Se imprime en la solicitud, la declaración jurada y los datos administrativos."
          value={answers.category ?? ''}
          onChange={(event) => set({ category: event.currentTarget.value })}
          error={answers.category?.trim() ? undefined : 'Indica la categoría'}
        />
      </PositionCard>

      <Stack gap="sm">
        <Question
          question="¿Tienes ya el informe médico de aptitud?"
          value={answers.medicalStatus === 'report'}
          onChange={(yes) => set({ medicalStatus: yes ? 'report' : 'appointment' })}
          locked={locked}
          consequence={
            answers.medicalStatus === 'report'
              ? 'Aportarás el informe del Servicio de Prevención de Riesgos Laborales.'
              : 'Aportarás el justificante de la cita; el informe, cuando lo tengas.'
          }
        >
          {answers.medicalStatus === 'appointment' && (
            <Group gap="md">
              <Text size="sm">Pide cita previa:</Text>
              <ExternalLink href={MEDICAL_APPOINTMENT_URLS.badajoz}>Badajoz</ExternalLink>
              <ExternalLink href={MEDICAL_APPOINTMENT_URLS.caceres}>Cáceres</ExternalLink>
            </Group>
          )}
        </Question>

        <Question
          question="¿Tu título lo expidió la Universidad de Extremadura?"
          value={answers.degreeProof === 'uex_authorization'}
          onChange={(yes) =>
            set(
              yes
                ? { degreeProof: 'uex_authorization', foreignDegree: false }
                : { degreeProof: 'document' },
            )
          }
          locked={locked}
          consequence={
            answers.degreeProof === 'uex_authorization'
              ? 'Añadimos la autorización para que consulten tu título: no hace falta copia.'
              : 'Aportarás el título como documento electrónico original o copia auténtica.'
          }
        />

        {answers.degreeProof === 'document' && (
          <Question
            question="¿Obtuviste el título en el extranjero?"
            value={answers.foreignDegree}
            onChange={(yes) => set({ foreignDegree: yes })}
            locked={locked}
            consequence={
              answers.foreignDegree
                ? 'Aportarás también la homologación o declaración de equivalencia.'
                : undefined
            }
          />
        )}

        <Question
          question="¿Has trabajado antes en otra universidad pública u organismo público de investigación?"
          value={answers.previousPublicEmployment}
          onChange={(yes) => set({ previousPublicEmployment: yes })}
          locked={locked}
          consequence={
            answers.previousPublicEmployment ? 'Aportarás la hoja de servicios.' : undefined
          }
        />

        <Question
          question="¿Sigues desempeñando otra actividad pública o privada?"
          value={activity !== null}
          onChange={(yes) =>
            set({
              otherActivity: yes
                ? { activity: '', destination: null, authorizedBy: null, authorizationDate: null }
                : null,
            })
          }
          locked={locked}
          consequence={
            activity
              ? 'La declaración jurada la recogerá; puedes añadir la solicitud de compatibilidad.'
              : 'La declaración jurada dirá que no desempeñas otro puesto ni actividad incompatible.'
          }
        >
          {activity && (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput
                label="Actividad"
                withAsterisk
                readOnly={locked}
                value={activity.activity}
                onChange={(event) =>
                  set({ otherActivity: { ...activity, activity: event.currentTarget.value } })
                }
                onBlur={() => setActivityTouched(true)}
                error={
                  activityTouched && !activity.activity.trim() ? 'Describe la actividad' : undefined
                }
              />
              <TextInput
                label="Con destino en"
                readOnly={locked}
                value={activity.destination ?? ''}
                onChange={(event) =>
                  set({ otherActivity: { ...activity, destination: event.currentTarget.value } })
                }
              />
              <TextInput
                label="Compatibilidad concedida por"
                readOnly={locked}
                value={activity.authorizedBy ?? ''}
                onChange={(event) =>
                  set({ otherActivity: { ...activity, authorizedBy: event.currentTarget.value } })
                }
              />
              <DateInput
                label="Fecha de la autorización"
                valueFormat="DD/MM/YYYY"
                clearable={!locked}
                readOnly={locked}
                value={activity.authorizationDate}
                onChange={(value) =>
                  set({ otherActivity: { ...activity, authorizationDate: value } })
                }
              />
            </SimpleGrid>
          )}
        </Question>

        <Paper withBorder radius="lg" p="md">
          <Stack gap={4}>
            <Text fw={600}>
              Nacionalidad: {citizenship ? CITIZENSHIP_LABELS[citizenship] : 'sin indicar'}
            </Text>
            <Consequence>
              {citizenship === 'eu'
                ? 'Aportarás también el NIE.'
                : citizenship === 'other'
                  ? 'Aportarás también el NIE y el visado.'
                  : citizenship === 'spanish'
                    ? 'Basta con el DNI.'
                    : 'Indícala en tu perfil.'}{' '}
              <Anchor component={Link} to="/perfil" inherit>
                {citizenship ? 'Cambiar en el perfil' : 'Ir al perfil'}
              </Anchor>
            </Consequence>
          </Stack>
        </Paper>
      </Stack>

      <Disclosure
        label="Otro tipo de contrato"
        openLabel="Tipo de contrato"
        defaultOpened={answers.contractType !== 'pci'}
      >
        <Paper withBorder radius="lg" p="md">
          <Radio.Group
            label="Tipo de contrato"
            description="Casi siempre es PCI. Los otros piden además la matrícula de doctorado o la vida laboral."
            value={answers.contractType}
            onChange={(value) => !locked && changeContractType(value as ContractType)}
          >
            <Stack gap="xs" mt="xs">
              {CONTRACT_TYPES.map((type) => (
                <Radio
                  key={type}
                  value={type}
                  label={CONTRACT_TYPE_LABELS[type]}
                  disabled={locked}
                />
              ))}
            </Stack>
          </Radio.Group>
        </Paper>
      </Disclosure>

      <StepFooter onNext={onNext} aside={!locked && <SaveIndicator state={state} />} />
    </Stack>
  );
}

/** Pregunta de sí o no con la consecuencia de la respuesta en una línea. */
function Question({
  question,
  value,
  onChange,
  locked,
  consequence,
  children,
}: {
  question: string;
  value: boolean;
  onChange: (yes: boolean) => void;
  locked: boolean;
  consequence?: string;
  children?: ReactNode;
}) {
  return (
    <Paper withBorder radius="lg" p="md">
      <Stack gap="sm">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Text fw={600} style={{ flex: 1, minWidth: 200 }}>
            {question}
          </Text>
          <SegmentedControl
            value={value ? 'yes' : 'no'}
            onChange={(next) => onChange(next === 'yes')}
            data={[
              { value: 'yes', label: 'Sí' },
              { value: 'no', label: 'No' },
            ]}
            readOnly={locked}
            aria-label={question}
          />
        </Group>
        {consequence && <Consequence>{consequence}</Consequence>}
        {children}
      </Stack>
    </Paper>
  );
}

function Consequence({ children }: { children: ReactNode }) {
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      <IconArrowRight
        size={16}
        style={{ flexShrink: 0, marginTop: 3, color: 'var(--mantine-color-dimmed)' }}
        aria-hidden
      />
      <Text size="sm" c="dimmed">
        {children}
      </Text>
    </Group>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Anchor href={href} target="_blank" rel="noreferrer" size="sm">
      <Group gap={4} component="span">
        {children}
        <IconExternalLink size={14} />
      </Group>
    </Anchor>
  );
}
