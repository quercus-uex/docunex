import {
  DISABILITY_DEGREE_LABELS,
  DISABILITY_DEGREES,
  type FamilyMemberInput,
  MAX_FAMILY_MEMBERS,
  type ProfileInput,
  RELATIONSHIP_LABELS,
  RELATIONSHIP_SHORT_LABELS,
  RELATIONSHIPS,
} from '@docunex/shared';
import {
  ActionIcon,
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconEdit, IconPlus, IconTrash, IconUser } from '@tabler/icons-react';
import { useState } from 'react';
import { Controller, useFieldArray, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { DateField, Section } from './fields';

const NEW_MEMBER: FamilyMemberInput = {
  lastNames: '',
  firstName: '',
  relationship: 'child',
  birthDate: null,
  dependent: true,
  livesWithYou: true,
  disability: 'none',
  reducedMobility: false,
  adoptionDate: null,
  exclusiveCustody: false,
  cohabitingDescendants: null,
};

/** Familiar que se está editando: su posición y cómo estaba antes (para cancelar). */
interface Editing {
  index: number;
  /** `null` si es un familiar nuevo: al cancelar se quita. */
  previous: FamilyMemberInput | null;
}

/**
 * Cónyuge, hijos y ascendientes: impreso de datos administrativos y Modelo 145. Se muestran como
 * tarjetas resumidas; cada familiar se edita en un diálogo y se guarda al aceptarlo (`onSave`).
 */
export function FamilyFields({ onSave }: { onSave: () => void }) {
  const { control, getValues, trigger } = useFormContext<ProfileInput>();
  const members = useFieldArray({ control, name: 'familyMembers' });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);

  const add = () => {
    members.append(NEW_MEMBER);
    setEditing({ index: members.fields.length, previous: null });
  };
  const cancel = () => {
    if (!editing) return;
    if (editing.previous === null) members.remove(editing.index);
    else members.update(editing.index, editing.previous);
    setEditing(null);
  };
  const accept = async () => {
    if (!editing) return;
    if (!(await trigger(`familyMembers.${editing.index}`))) return;
    setEditing(null);
    onSave();
  };

  return (
    <Section
      title="Familiares"
      description="El cónyuge y los hijos van en el impreso de datos administrativos. Los hijos menores de 25 años y los ascendientes mayores de 65 que conviven contigo (o con discapacidad) cuentan para la retención del IRPF."
    >
      <Stack gap="sm">
        {members.fields.length === 0 && (
          <Text c="dimmed">
            No has añadido familiares. Si no tienes cónyuge ni hijos, no hace falta.
          </Text>
        )}
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          {members.fields.map((item, index) => (
            <MemberSummary
              key={item.id}
              index={index}
              onEdit={() =>
                setEditing({
                  index,
                  previous: structuredClone(getValues(`familyMembers.${index}`) ?? NEW_MEMBER),
                })
              }
              onRemove={() => setRemoving(index)}
            />
          ))}
        </SimpleGrid>
        <Group>
          <Button
            variant="light"
            leftSection={<IconPlus size={16} />}
            disabled={members.fields.length >= MAX_FAMILY_MEMBERS}
            onClick={add}
          >
            Añadir familiar
          </Button>
        </Group>
      </Stack>

      <Modal
        opened={editing !== null}
        onClose={cancel}
        title={editing?.previous === null ? 'Añadir familiar' : 'Editar familiar'}
      >
        {editing && (
          <Stack>
            <MemberFields index={editing.index} />
            <Group justify="flex-end">
              <Button variant="default" onClick={cancel}>
                Cancelar
              </Button>
              <Button onClick={() => void accept()}>Guardar</Button>
            </Group>
          </Stack>
        )}
      </Modal>

      <Modal opened={removing !== null} onClose={() => setRemoving(null)} title="Quitar familiar">
        <Stack>
          <Text>
            ¿Quitar a {removing !== null && memberName(getValues(`familyMembers.${removing}`))} de
            tu perfil?
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button
              color="red"
              onClick={() => {
                if (removing !== null) members.remove(removing);
                setRemoving(null);
                onSave();
              }}
            >
              Quitar
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Section>
  );
}

function memberName(member: FamilyMemberInput | undefined): string {
  const name = [member?.firstName, member?.lastNames].filter(Boolean).join(' ').trim();
  return name || 'este familiar';
}

/** «Lola García · Hijo/a · 2020 · a cargo». */
function MemberSummary({
  index,
  onEdit,
  onRemove,
}: {
  index: number;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { control } = useFormContext<ProfileInput>();
  const member = useWatch({ control, name: `familyMembers.${index}` });
  const { errors } = useFormState({ control, name: `familyMembers.${index}` });
  const hasErrors = errors.familyMembers?.[index] !== undefined;
  if (!member) return null;
  const details = [
    RELATIONSHIP_SHORT_LABELS[member.relationship],
    member.birthDate ? `nacido/a en ${member.birthDate.slice(0, 4)}` : null,
    member.relationship !== 'ascendant' && member.dependent ? 'a cargo' : null,
    member.relationship !== 'spouse' && member.livesWithYou ? 'convive contigo' : null,
    member.relationship !== 'spouse' && member.disability !== 'none' ? 'con discapacidad' : null,
  ].filter(Boolean);
  return (
    <Paper
      withBorder
      p="sm"
      style={hasErrors ? { borderColor: 'var(--mantine-color-error)' } : undefined}
    >
      <Group wrap="nowrap" gap="sm">
        <IconUser size={22} stroke={1.75} style={{ flexShrink: 0 }} aria-hidden />
        <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
          <Text fw={600} truncate>
            {memberName(member)}
          </Text>
          <Text size="sm" c="dimmed">
            {details.join(' · ')}
          </Text>
          {hasErrors && (
            <Badge color="red" variant="light" size="sm" mt={4}>
              Faltan datos
            </Badge>
          )}
        </Stack>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label={`Editar a ${memberName(member)}`}
          onClick={onEdit}
        >
          <IconEdit size={18} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="red"
          aria-label={`Quitar a ${memberName(member)}`}
          onClick={onRemove}
        >
          <IconTrash size={18} />
        </ActionIcon>
      </Group>
    </Paper>
  );
}

/** Datos de un familiar, ligados al formulario del perfil. */
function MemberFields({ index }: { index: number }) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<ProfileInput>();
  const relationship = useWatch({ control, name: `familyMembers.${index}.relationship` });
  const memberErrors = errors.familyMembers?.[index];
  return (
    <Stack>
      <Controller
        control={control}
        name={`familyMembers.${index}.relationship`}
        render={({ field }) => (
          <Select
            label="Parentesco"
            data={RELATIONSHIPS.map((value) => ({
              value,
              label: RELATIONSHIP_LABELS[value],
            }))}
            value={field.value}
            onChange={(value) => value && field.onChange(value)}
            allowDeselect={false}
          />
        )}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput
          label="Nombre"
          error={memberErrors?.firstName?.message}
          {...register(`familyMembers.${index}.firstName`)}
        />
        <TextInput
          label="Apellidos"
          error={memberErrors?.lastNames?.message}
          {...register(`familyMembers.${index}.lastNames`)}
        />
      </SimpleGrid>
      <DateField name={`familyMembers.${index}.birthDate`} label="Fecha de nacimiento" />
      <Stack gap="xs">
        {relationship !== 'ascendant' && (
          <Checkbox label="Está a tu cargo" {...register(`familyMembers.${index}.dependent`)} />
        )}
        {relationship !== 'spouse' && (
          <Checkbox label="Convive contigo" {...register(`familyMembers.${index}.livesWithYou`)} />
        )}
        {relationship === 'child' && (
          <Checkbox
            label="Convive solo contigo, no con el otro progenitor"
            {...register(`familyMembers.${index}.exclusiveCustody`)}
          />
        )}
        {relationship !== 'spouse' && (
          <Checkbox
            label="Tiene movilidad reducida (necesita ayuda de terceros)"
            {...register(`familyMembers.${index}.reducedMobility`)}
          />
        )}
      </Stack>
      {relationship !== 'spouse' && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Controller
            control={control}
            name={`familyMembers.${index}.disability`}
            render={({ field }) => (
              <Select
                label="Discapacidad"
                data={DISABILITY_DEGREES.map((value) => ({
                  value,
                  label: DISABILITY_DEGREE_LABELS[value],
                }))}
                value={field.value}
                onChange={(value) => value && field.onChange(value)}
                allowDeselect={false}
              />
            )}
          />
          {relationship === 'child' && (
            <DateField
              name={`familyMembers.${index}.adoptionDate`}
              label="Fecha de adopción o acogimiento"
              description="Solo si es adoptado/a o acogido/a"
            />
          )}
          {relationship === 'ascendant' && (
            <Controller
              control={control}
              name={`familyMembers.${index}.cohabitingDescendants`}
              render={({ field }) => (
                <NumberInput
                  label="Descendientes con los que convive"
                  description="Incluido tú; vacío si solo convive contigo"
                  min={1}
                  max={20}
                  allowDecimal={false}
                  value={field.value ?? ''}
                  onChange={(value) => field.onChange(typeof value === 'number' ? value : null)}
                />
              )}
            />
          )}
        </SimpleGrid>
      )}
    </Stack>
  );
}
