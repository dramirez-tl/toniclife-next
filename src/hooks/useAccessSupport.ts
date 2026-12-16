// useAccessSupport.ts - Soporte de acceso (Admin › Soporte de acceso).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accessSupportService } from '@/services/accessSupport.service';
import type {
  AddSupportCaseDto,
  FinishCallDto,
  SupportCaseDetail,
  SupportListParams,
  UpdateSupportCaseDto,
  UpdateSupportContactDto,
} from '@/types/accessSupport';

export const accessSupportKeys = {
  all: ['access-support'] as const,
  lists: () => [...accessSupportKeys.all, 'list'] as const,
  list: (params: SupportListParams) => [...accessSupportKeys.lists(), params] as const,
  detail: (customerId: string) => [...accessSupportKeys.all, 'detail', customerId] as const,
};

/** Se refresca cada minuto: varias personas trabajan la misma lista y la gente entra por su cuenta. */
export const useSupportCases = (params: SupportListParams) =>
  useQuery({
    queryKey: accessSupportKeys.list(params),
    queryFn: () => accessSupportService.list(params),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    retry: false,
  });

/** El caso abierto se revisa seguido: en la llamada se ve aquí mismo cuando la persona ya entró. */
export const useSupportCase = (customerId: string | null) =>
  useQuery({
    queryKey: accessSupportKeys.detail(customerId ?? ''),
    queryFn: () => accessSupportService.detail(customerId as string),
    enabled: !!customerId,
    refetchInterval: 15_000,
  });

/** Toda acción devuelve el caso ya actualizado: se pone en pantalla y la lista se vuelve a pedir. */
function useCaseMutation<V>(mutationFn: (vars: V) => Promise<SupportCaseDetail>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (detail) => {
      queryClient.setQueryData(accessSupportKeys.detail(detail.customerId), detail);
      return queryClient.invalidateQueries({ queryKey: accessSupportKeys.lists() });
    },
  });
}

export const useAddSupportCase = () => useCaseMutation((dto: AddSupportCaseDto) => accessSupportService.add(dto));

export const useUpdateSupportCase = (customerId: string) =>
  useCaseMutation((dto: UpdateSupportCaseDto) => accessSupportService.update(customerId, dto));

export const useFinishSupportCall = (customerId: string) =>
  useCaseMutation((dto: FinishCallDto) => accessSupportService.finishCall(customerId, dto));

export const useUpdateSupportContact = (customerId: string) =>
  useCaseMutation((dto: UpdateSupportContactDto) => accessSupportService.updateContact(customerId, dto));

export const useSendSupportLink = (customerId: string) =>
  useCaseMutation<void>(() => accessSupportService.sendLink(customerId));

export const useSendSupportCode = (customerId: string) =>
  useCaseMutation<void>(() => accessSupportService.sendCode(customerId));

export const useUnlockSupportAccount = (customerId: string) =>
  useCaseMutation<void>(() => accessSupportService.unlock(customerId));
