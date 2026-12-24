import type { SessionUser } from '@docunex/shared';
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api/client';
import { sessionQueryKey } from './auth/session';
import { setPendingImportOwner } from './merits/import/importSession';

export const queryClient: QueryClient = new QueryClient({
  // Si cualquier consulta recibe 401, la sesión ha caducado: se olvida y RequireAuth lleva al login.
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        queryClient.setQueryData(sessionQueryKey, null);
      }
    },
  }),
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});

// Lo que se guarda en el navegador fuera de la caché (la importación del CVN a medias) es de un
// usuario: se descarta al cerrar la sesión o al entrar otra persona.
queryClient.getQueryCache().subscribe((event) => {
  if (event.type !== 'updated' || event.query.queryKey[0] !== sessionQueryKey[0]) return;
  const user = event.query.state.data as SessionUser | null | undefined;
  if (user !== undefined) setPendingImportOwner(user?.id ?? null);
});
