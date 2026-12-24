import type { ContractData, ProcedureDtoOf, UpdateProcedureInput } from '@docunex/shared';
import { useUpdateProcedure } from '../api';

/**
 * Guarda cambios parciales de los datos de la formalización. Varias partes del asistente editan
 * campos distintos de `data` (situación, plazo, firma) y pueden guardar a la vez: cada una envía
 * solo los campos que cambia y la API los mezcla con los guardados, así ninguna reenvía valores
 * viejos de los campos de otra.
 */
export function useSaveContractData(procedure: ProcedureDtoOf<'contract_formalization'>) {
  const update = useUpdateProcedure(procedure.id);
  const save = (
    patch: Partial<ContractData>,
    rest: Omit<UpdateProcedureInput, 'data'> = {},
  ): Promise<unknown> => update.mutateAsync({ ...rest, data: patch });
  return { save, isPending: update.isPending };
}
