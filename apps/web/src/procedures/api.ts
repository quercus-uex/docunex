import type {
  CreateProcedureInput,
  DuplicateProcedureInput,
  PackageDto,
  PackageSummaryDto,
  ProcedureDto,
  RegistryEntryInput,
  UpdateProcedureInput,
  ValidationResult,
} from '@docunex/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/client';

const proceduresKey = ['procedures'] as const;

export function useProcedures() {
  return useQuery({
    queryKey: proceduresKey,
    queryFn: () => api<ProcedureDto[]>('/procedures'),
  });
}

export function useProcedure(id: string) {
  return useQuery({
    queryKey: [...proceduresKey, id],
    queryFn: () => api<ProcedureDto>(`/procedures/${id}`),
  });
}

/** Guarda el trámite devuelto por la API en la caché y refresca lo que depende de él. */
function useStoreProcedure() {
  const queryClient = useQueryClient();
  return (procedure: ProcedureDto) => {
    queryClient.setQueryData([...proceduresKey, procedure.id], procedure);
    void queryClient.invalidateQueries({ queryKey: proceduresKey, exact: true });
    void queryClient.invalidateQueries({ queryKey: ['positions'] });
    void queryClient.invalidateQueries({ queryKey: ['documents'] });
    void queryClient.invalidateQueries({ queryKey: ['validation', procedure.id] });
  };
}

export function useCreateProcedure() {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: (input: CreateProcedureInput) =>
      api<ProcedureDto>('/procedures', { method: 'POST', json: input }),
    onSuccess: store,
  });
}

/** Reutiliza una solicitud PCI para otra convocatoria: crea un borrador para la plaza nueva. */
export function useDuplicateProcedure(id: string) {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: (input: DuplicateProcedureInput) =>
      api<ProcedureDto>(`/procedures/${id}/duplicate`, { method: 'POST', json: input }),
    onSuccess: store,
  });
}

export function useUpdateProcedure(id: string) {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: (input: UpdateProcedureInput) =>
      api<ProcedureDto>(`/procedures/${id}`, { method: 'PATCH', json: input }),
    onSuccess: store,
  });
}

export function useSetProcedureMerits(id: string) {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: (meritIds: string[]) =>
      api<ProcedureDto>(`/procedures/${id}/merits`, { method: 'PUT', json: { meritIds } }),
    onSuccess: store,
  });
}

/** Sustituye los documentos de un hueco del trámite. */
export function useSetSlotDocuments(id: string) {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: ({ slot, documentIds }: { slot: string; documentIds: string[] }) =>
      api<ProcedureDto>(`/procedures/${id}/documents/${slot}`, {
        method: 'PUT',
        json: { documentIds },
      }),
    onSuccess: store,
  });
}

/** Anota el nº de registro: el trámite pasa a registrado. */
export function useRegisterProcedure(id: string) {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: (input: RegistryEntryInput) =>
      api<ProcedureDto>(`/procedures/${id}/registry-entries`, { method: 'POST', json: input }),
    onSuccess: store,
  });
}

export function useUpdateRegistryEntry(id: string) {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: ({ entryId, ...input }: RegistryEntryInput & { entryId: string }) =>
      api<ProcedureDto>(`/procedures/${id}/registry-entries/${entryId}`, {
        method: 'PATCH',
        json: input,
      }),
    onSuccess: store,
  });
}

/** Cierra o reabre un trámite registrado. */
export function useSetProcedureStatus(id: string) {
  const store = useStoreProcedure();
  return useMutation({
    mutationFn: (status: 'registered' | 'closed') =>
      api<ProcedureDto>(`/procedures/${id}/status`, { method: 'PATCH', json: { status } }),
    onSuccess: store,
  });
}

export function useDeleteProcedure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/procedures/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: proceduresKey });
      void queryClient.invalidateQueries({ queryKey: ['positions'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
  });
}

export function useValidation(id: string, enabled = true) {
  return useQuery({
    queryKey: ['validation', id],
    queryFn: () => api<ValidationResult>(`/procedures/${id}/validation`),
    enabled,
    // Depende también de méritos, documentos y perfil: se recalcula al volver al paso.
    staleTime: 0,
  });
}

export function useGenerate(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<PackageSummaryDto>(`/procedures/${id}/packages`, { method: 'POST' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: [...proceduresKey, id] }),
  });
}

export function usePackage(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['packages', id],
    queryFn: () => api<PackageDto>(`/packages/${id}`),
    enabled: id !== undefined && enabled,
  });
}

export function packageFileUrl(id: string, index = 0): string {
  return `/api/packages/${id}/files/${index}`;
}

export function packageZipUrl(id: string): string {
  return `/api/packages/${id}/zip`;
}

/**
 * Sigue la generación por SSE. Devuelve el último estado recibido; al terminar refresca el trámite
 * y el expediente completo.
 */
export function usePackageProgress(pkg: PackageSummaryDto | null | undefined) {
  const queryClient = useQueryClient();
  const [live, setLive] = useState<PackageSummaryDto | null>(null);
  const running = pkg?.status === 'queued' || pkg?.status === 'running';
  const id = pkg?.id;

  useEffect(() => {
    if (!running || !id) return;
    const source = new EventSource(`/api/packages/${id}/events`);
    source.onmessage = (event: MessageEvent<string>) => {
      const summary = JSON.parse(event.data) as PackageSummaryDto;
      setLive(summary);
      if (summary.status === 'done' || summary.status === 'failed') {
        source.close();
        void queryClient.invalidateQueries({ queryKey: proceduresKey });
        void queryClient.invalidateQueries({ queryKey: ['packages', id] });
        // `outdated` se compara con el último expediente generado.
        void queryClient.invalidateQueries({ queryKey: ['validation', summary.procedureId] });
      }
    };
    // Si se corta, EventSource reintenta solo; al terminar el servidor cierra y no hay reintento útil.
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) source.close();
    };
    return () => source.close();
  }, [id, running, queryClient]);

  return live?.id === id ? live : (pkg ?? null);
}
