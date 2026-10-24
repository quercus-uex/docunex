import type { AccountDto, ChangePasswordInput, DeleteAccountInput } from '@docunex/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { sessionQueryKey } from '../auth/session';

/** Descarga de todos los datos (ZIP). Es un enlace normal: el navegador gestiona la descarga. */
export const ACCOUNT_EXPORT_URL = '/api/account/export';

export function useAccount() {
  return useQuery({ queryKey: ['account'], queryFn: () => api<AccountDto>('/account') });
}

/** Cambia la contraseña. La sesión actual sigue abierta (la API renueva la cookie). */
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      api<void>('/auth/password/change', { method: 'POST', json: input }),
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DeleteAccountInput) =>
      api<void>('/account', { method: 'DELETE', json: input }),
    onSuccess: () => {
      queryClient.removeQueries();
      queryClient.setQueryData(sessionQueryKey, null);
    },
  });
}
