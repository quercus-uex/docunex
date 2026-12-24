import type {
  DocumentDto,
  DocumentKind,
  DocumentSuggestion,
  DocumentUsagesDto,
  UpdateDocumentInput,
  UploadResult,
} from '@docunex/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export interface DocumentFilters {
  kind?: DocumentKind;
  q?: string;
  unused?: boolean;
}

const documentsKey = ['documents'] as const;

/** Validaciones de los trámites: dependen del tipo, la fecha y el estado de sus documentos. */
const validationKey = ['validation'];

function invalidateDocuments(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: documentsKey }),
    queryClient.invalidateQueries({ queryKey: validationKey }),
  ]);
}

export function documentFileUrl(id: string, variant: 'pdf' | 'original' = 'pdf'): string {
  return `/api/documents/${id}/file?variant=${variant}`;
}

export function useDocuments(filters: DocumentFilters = {}) {
  const params = new URLSearchParams();
  if (filters.kind) params.set('kind', filters.kind);
  if (filters.q) params.set('q', filters.q);
  if (filters.unused) params.set('unused', 'true');
  const query = params.size > 0 ? `?${params}` : '';

  const queryClient = useQueryClient();
  const queryKey = [...documentsKey, filters];
  return useQuery({
    queryKey,
    queryFn: async () => {
      const before = queryClient.getQueryData<DocumentDto[]>(queryKey);
      const documents = await api<DocumentDto[]>(`/documents${query}`);
      // Un documento que termina de procesarse cambia la validación de los trámites que lo usan.
      if (before?.some((document) => document.status === 'processing')) {
        void queryClient.invalidateQueries({ queryKey: validationKey });
      }
      return documents;
    },
    // Mientras haya documentos procesándose, se consulta periódicamente su estado.
    refetchInterval: (current) =>
      current.state.data?.some((document) => document.status === 'processing') ? 1500 : false,
  });
}

export function useDocumentUsages(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...documentsKey, id, 'usages'],
    queryFn: () => api<DocumentUsagesDto>(`/documents/${id}/usages`),
    enabled,
  });
}

export interface UploadInput {
  files: File[];
  kind?: DocumentKind;
  /** Une todos los ficheros, en su orden, en un único documento. */
  combine?: boolean;
  /** Nombre del documento unido. */
  name?: string;
}

export function useUploadDocuments() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ files, kind, combine, name }: UploadInput) => {
      const body = new FormData();
      if (kind) body.append('kind', kind);
      if (combine) body.append('combine', 'true');
      if (combine && name) body.append('name', name);
      for (const file of files) body.append('files', file);
      return api<UploadResult[]>('/documents', { method: 'POST', body });
    },
    onSuccess: () => invalidateDocuments(queryClient),
  });
}

export function useUpdateDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateDocumentInput }) =>
      api<DocumentDto>(`/documents/${id}`, { method: 'PATCH', json: input }),
    onSuccess: () => invalidateDocuments(queryClient),
  });
}

/** Cambios que propone una sugerencia respecto a los datos actuales del documento. */
export function suggestedChanges(
  document: Pick<DocumentDto, 'name' | 'kind' | 'issuedAt' | 'expiresAt'> & {
    suggestion: DocumentSuggestion | null;
  },
): UpdateDocumentInput {
  const { suggestion } = document;
  if (!suggestion) return {};
  const changes: UpdateDocumentInput = {};
  if (suggestion.kind !== null && suggestion.kind !== document.kind) changes.kind = suggestion.kind;
  if (suggestion.name !== null && suggestion.name !== document.name) changes.name = suggestion.name;
  if (suggestion.issuedAt !== null && suggestion.issuedAt !== document.issuedAt) {
    changes.issuedAt = suggestion.issuedAt;
  }
  if (suggestion.expiresAt && suggestion.expiresAt !== document.expiresAt) {
    changes.expiresAt = suggestion.expiresAt;
  }
  return changes;
}

/**
 * Acepta la sugerencia de un documento: guarda los datos propuestos (cualquier cambio la da por
 * revisada).
 */
export function useAcceptSuggestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (document: DocumentDto) =>
      api<DocumentDto>(`/documents/${document.id}`, {
        method: 'PATCH',
        json: suggestedChanges(document),
      }),
    onSuccess: () => invalidateDocuments(queryClient),
  });
}

/** Descarta la sugerencia de un documento sin cambiarlo. */
export function useDismissSuggestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<DocumentDto>(`/documents/${id}/suggestion/dismiss`, { method: 'POST' }),
    onSuccess: () => invalidateDocuments(queryClient),
  });
}

export function useDeleteDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/documents/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentsKey });
      // El perfil puede apuntar al documento borrado (copia del DNI).
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}

export function useReprocessDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<DocumentDto>(`/documents/${id}/reprocess`, { method: 'POST' }),
    onSuccess: () => invalidateDocuments(queryClient),
  });
}
