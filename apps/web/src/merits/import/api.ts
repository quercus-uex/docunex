import type { BulkMeritsInput, MeritDto, MeritImportDto } from '@docunex/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';

/** Lee el CVN y devuelve los méritos que propone. No guarda nada. */
export function useImportCvn() {
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return api<MeritImportDto>('/merits/import/cvn', { method: 'POST', body });
    },
  });
}

/** Añade de una vez los méritos aceptados. */
export function useAddMerits() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: BulkMeritsInput) =>
      api<MeritDto[]>('/merits/bulk', { method: 'POST', json: input }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['merits'] }),
  });
}
