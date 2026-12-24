import type { LoginInput, SessionUser } from '@docunex/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api/client';
import { clearPendingImport } from '../merits/import/importSession';

export const sessionQueryKey = ['session'] as const;

/**
 * Sesión recién abierta (inicio de sesión, confirmación del correo, contraseña nueva): se olvida lo
 * que hubiera en caché, que pudo ser de otra persona en un ordenador compartido.
 */
export function startSession(queryClient: QueryClient, user: SessionUser) {
  queryClient.removeQueries();
  queryClient.setQueryData(sessionQueryKey, user);
}

/** Sesión cerrada (o cuenta borrada): se olvida todo lo del usuario que queda en el navegador. */
export function endSession(queryClient: QueryClient) {
  clearPendingImport();
  queryClient.clear();
  queryClient.setQueryData(sessionQueryKey, null);
}

/** Usuario de la sesión actual, o `null` si no hay sesión. */
export function useSession() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: async (): Promise<SessionUser | null> => {
      try {
        return await api<SessionUser>('/auth/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) =>
      api<SessionUser>('/auth/login', { method: 'POST', json: input }),
    onSuccess: (user) => startSession(queryClient, user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSuccess: () => endSession(queryClient),
  });
}
