import type { ProcedureDtoOf } from '@docunex/shared';
import { Autocomplete, SimpleGrid, Stack } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useState } from 'react';
import { SaveIndicator } from '../SaveIndicator';
import { useAutoSave } from '../useAutoSave';
import { useSaveContractData } from './useSaveContractData';

const PLACES = ['Badajoz', 'Cáceres', 'Mérida', 'Plasencia'];

/** "Badajoz, a 24/10/2026": localidad y fecha con las que se firman los impresos. */
export function SigningFields({
  procedure,
  locked,
}: {
  procedure: ProcedureDtoOf<'contract_formalization'>;
  locked: boolean;
}) {
  const { save } = useSaveContractData(procedure);
  const [value, setValue] = useState({
    place: procedure.data.place ?? '',
    date: procedure.date,
  });
  const state = useAutoSave(value, ({ place, date }) =>
    save({ place: place.trim() || null }, { date }),
  );

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Autocomplete
          label="Localidad de la firma"
          description="«Badajoz, a …» de los impresos"
          data={PLACES}
          value={value.place}
          onChange={(place) => setValue((current) => ({ ...current, place }))}
          readOnly={locked}
          error={value.place.trim() ? undefined : 'Indica la localidad'}
        />
        <DateInput
          label="Fecha de los impresos"
          description="La declaración jurada va sin fecha"
          valueFormat="DD/MM/YYYY"
          clearable={!locked}
          readOnly={locked}
          value={value.date}
          onChange={(date) => setValue((current) => ({ ...current, date }))}
          error={value.date ? undefined : 'Indica la fecha'}
        />
      </SimpleGrid>
      {!locked && <SaveIndicator state={state} />}
    </Stack>
  );
}
