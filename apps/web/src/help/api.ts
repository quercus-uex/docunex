import type { FeedbackInput, PreferencesDto, UpdatePreferencesInput } from '@docunex/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

/** Versión de la web, si se compiló con `VITE_APP_VERSION`. */
export const APP_VERSION: string | null =
  (import.meta.env.VITE_APP_VERSION as string | undefined) || null;

export function useSendFeedback() {
  return useMutation({
    mutationFn: (input: FeedbackInput) => api<void>('/feedback', { method: 'POST', json: input }),
  });
}

const preferencesKey = ['preferences'] as const;

export function usePreferences() {
  return useQuery({
    queryKey: preferencesKey,
    queryFn: () => api<PreferencesDto>('/preferences'),
  });
}

export function useUpdatePreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdatePreferencesInput) =>
      api<PreferencesDto>('/preferences', { method: 'PATCH', json: input }),
    onSuccess: (preferences) => queryClient.setQueryData(preferencesKey, preferences),
  });
}
