import {
  type AuthProvidersDto,
  EMAIL_NOT_VERIFIED,
  type EmailOnlyInput,
  type RegisterInput,
  type ResetPasswordInput,
  type SessionUser,
  type VerifyEmailInput,
} from '@docunex/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api/client';
import { sessionQueryKey } from './session';

/** Cómo se puede entrar (contraseña, cuenta de la UEx) y datos públicos de la instalación. */
export function useProviders() {
  return useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: () => api<AuthProvidersDto>('/auth/providers'),
    staleTime: Infinity,
  });
}

/** Si el error del login es que el correo aún no se ha confirmado. */
export function isEmailNotVerified(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 403 &&
    (error.body as { code?: string } | null)?.code === EMAIL_NOT_VERIFIED
  );
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      api<void>('/auth/register', { method: 'POST', json: input }),
  });
}

export function useResendVerification() {
  return useMutation({
    mutationFn: (input: EmailOnlyInput) =>
      api<void>('/auth/verify-email/resend', { method: 'POST', json: input }),
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (input: EmailOnlyInput) =>
      api<void>('/auth/password/forgot', { method: 'POST', json: input }),
  });
}

/** Confirma el correo con el enlace; la API abre la sesión. */
export function useVerifyEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: VerifyEmailInput) =>
      api<SessionUser>('/auth/verify-email', { method: 'POST', json: input }),
    onSuccess: (user) => queryClient.setQueryData(sessionQueryKey, user),
  });
}

/** Contraseña nueva con el enlace del correo; la API abre la sesión. */
export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ResetPasswordInput) =>
      api<SessionUser>('/auth/password/reset', { method: 'POST', json: input }),
    onSuccess: (user) => queryClient.setQueryData(sessionQueryKey, user),
  });
}
