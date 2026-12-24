import {
  type DisabilityDegree,
  FAMILY_SITUATION_LABELS,
  FAMILY_SITUATIONS,
  type FamilySituation,
  type ProfileInput,
} from '@docunex/shared';
import {
  Anchor,
  Checkbox,
  NumberInput,
  Radio,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { Link } from 'react-router';
import { DateField, Section } from './fields';

/** Las situaciones del apartado 1 del Modelo 145, dichas con palabras sencillas. */
const FAMILY_SITUATION_QUESTIONS: Record<FamilySituation, string> = {
  single_parent: 'Vivo solo/a con mis hijos menores de 18 años',
  dependent_spouse: 'Estoy casado/a y mi cónyuge gana menos de 1.500 € al año',
  other: 'Otra situación (sin hijos, o mi cónyuge gana más de 1.500 € al año…)',
  undisclosed: 'Prefiero no indicar mi situación familiar',
};

/** Pregunta de la situación familiar (y el NIF del cónyuge si hace falta). */
export function FamilySituationField() {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<ProfileInput>();
  const situation = useWatch({ control, name: 'tax.familySituation' });
  return (
    <Stack gap="sm">
      <Controller
        control={control}
        name="tax.familySituation"
        render={({ field }) => (
          <Radio.Group
            label="¿Cuál es tu situación familiar?"
            description="Es el apartado 1 del Modelo 145. Debajo de cada opción está el texto oficial."
            value={field.value ?? null}
            onChange={field.onChange}
            error={errors.tax?.familySituation?.message}
          >
            <Stack gap="sm" mt="xs">
              {FAMILY_SITUATIONS.map((value) => (
                <Radio
                  key={value}
                  value={value}
                  label={FAMILY_SITUATION_QUESTIONS[value]}
                  description={FAMILY_SITUATION_LABELS[value]}
                />
              ))}
            </Stack>
          </Radio.Group>
        )}
      />
      {situation === 'dependent_spouse' && (
        <TextInput
          label="NIF del cónyuge"
          maw={320}
          error={errors.tax?.spouseNif?.message}
          {...register('tax.spouseNif')}
        />
      )}
    </Stack>
  );
}

const DISABILITY_QUESTIONS: Record<DisabilityDegree, string> = {
  none: 'No (o es inferior al 33 %)',
  from33: 'Sí, del 33 % al 64 %',
  from65: 'Sí, del 65 % o más',
};

/** Datos del Modelo 145 (comunicación de datos al pagador para la retención del IRPF). */
export function TaxFields() {
  const { register, control, setValue } = useFormContext<ProfileInput>();
  const disability = useWatch({ control, name: 'tax.disability' });
  const reducedMobility = useWatch({ control, name: 'tax.reducedMobility' });
  const mobility = useWatch({ control, name: 'tax.geographicMobility' });
  const spousePension = useWatch({ control, name: 'tax.spousePension' });
  const childSupport = useWatch({ control, name: 'tax.childSupport' });
  // Las cantidades por resolución judicial solo se piden si se contesta que sí.
  const [paysSupport, setPaysSupport] = useState(
    () => (spousePension ?? null) !== null || (childSupport ?? null) !== null,
  );

  return (
    <Stack>
      <Text c="dimmed">
        Con estas respuestas la universidad calcula la retención del IRPF de tu nómina. Los hijos y
        ascendientes se toman de la pestaña{' '}
        <Anchor component={Link} to="/perfil?seccion=familia">
          Familia
        </Anchor>
        .
      </Text>
      <Section title="Situación familiar">
        <FamilySituationField />
      </Section>
      <SimpleGrid cols={{ base: 1, xl: 2 }}>
        <Section title="Discapacidad y movilidad">
          <Controller
            control={control}
            name="tax.disability"
            render={({ field }) => (
              <Radio.Group
                label="¿Tienes reconocida una discapacidad?"
                value={field.value}
                onChange={(value) => field.onChange(value)}
              >
                <Stack gap="xs" mt="xs">
                  {(Object.keys(DISABILITY_QUESTIONS) as DisabilityDegree[]).map((value) => (
                    <Radio key={value} value={value} label={DISABILITY_QUESTIONS[value]} />
                  ))}
                </Stack>
              </Radio.Group>
            )}
          />
          {(disability !== 'none' || reducedMobility) && (
            <Checkbox
              label="Tengo acreditada la necesidad de ayuda de terceras personas o movilidad reducida"
              {...register('tax.reducedMobility')}
            />
          )}
          <Checkbox
            label="Estaba en el paro (inscrito/a en la oficina de empleo) y aceptar este puesto me ha exigido trasladar mi residencia a otro municipio"
            {...register('tax.geographicMobility')}
          />
          {mobility && <DateField name="tax.mobilityDate" label="Fecha del traslado" />}
        </Section>
        <Section title="Pagos">
          <Switch
            label="Pago una pensión compensatoria a mi cónyuge o alimentos a mis hijos por resolución judicial"
            checked={paysSupport}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setPaysSupport(checked);
              if (!checked) {
                setValue('tax.spousePension', null, { shouldDirty: true });
                setValue('tax.childSupport', null, { shouldDirty: true });
              }
            }}
          />
          {paysSupport && (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <AmountField
                name="tax.spousePension"
                label="Pensión compensatoria al cónyuge (€/año)"
              />
              <AmountField
                name="tax.childSupport"
                label="Anualidades por alimentos a los hijos (€/año)"
              />
            </SimpleGrid>
          )}
          <Checkbox
            label="Pago un préstamo por la vivienda habitual adquirida antes de 2013 con derecho a deducción, y mis retribuciones son inferiores a 33.007,20 € anuales"
            {...register('tax.housingLoan')}
          />
        </Section>
      </SimpleGrid>
    </Stack>
  );
}

function AmountField({
  name,
  label,
}: {
  name: 'tax.spousePension' | 'tax.childSupport';
  label: string;
}) {
  const { control } = useFormContext<ProfileInput>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <NumberInput
          label={label}
          description="Fijada por resolución judicial"
          min={0}
          decimalScale={2}
          decimalSeparator=","
          thousandSeparator="."
          value={field.value ?? ''}
          onChange={(value) => field.onChange(typeof value === 'number' ? value : null)}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}
