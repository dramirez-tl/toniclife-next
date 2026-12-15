// useCustomerSuccession.ts — Hooks de la sucesión de titular de un número de
// distribuidor (admin). Los avisos (toasts) los pone la pantalla.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerSuccessionService } from '@/services/customer-succession.service';
import type { SuccessionFileUrl, SuccessionPreview, SuccessionResult } from '@/types/customer-succession';

export const successionKeys = {
  all: ['customer-succession'] as const,
  preview: (customerId: string) => [...successionKeys.all, 'preview', customerId] as const,
};

/** La vista previa trae también el historial: una sola consulta para la pantalla. */
export function useSuccessionPreview(customerId: string | undefined, enabled = true) {
  return useQuery<SuccessionPreview>({
    queryKey: successionKeys.preview(customerId ?? ''),
    queryFn: () => customerSuccessionService.preview(customerId as string),
    enabled: enabled && !!customerId,
    // Lo que se quita depende de cómo está la ficha AHORA: sin caché larga.
    staleTime: 0,
    gcTime: 60 * 1000,
    retry: false,
  });
}

export function useApplySuccession() {
  const queryClient = useQueryClient();
  return useMutation<
    SuccessionResult,
    unknown,
    { customerId: string; form: FormData; onProgress?: (percent: number) => void }
  >({
    mutationFn: ({ customerId, form, onProgress }) =>
      customerSuccessionService.apply(customerId, form, onProgress),
    onSuccess: (_result, { customerId }) => {
      void queryClient.invalidateQueries({ queryKey: successionKeys.preview(customerId) });
    },
  });
}

/** Pide el enlace temporal del expediente (no se guarda en caché: vence en 15 min). */
export function useSuccessionFileUrl() {
  return useMutation<SuccessionFileUrl, unknown, { customerId: string; successionId: string }>({
    mutationFn: ({ customerId, successionId }) =>
      customerSuccessionService.fileUrl(customerId, successionId),
  });
}
