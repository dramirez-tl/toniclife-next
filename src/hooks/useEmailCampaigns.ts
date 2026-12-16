// useEmailCampaigns.ts - Comercial › Correos.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { emailCampaignsService } from '@/services/emailCampaigns.service';
import type { EmailCampaignDetail, EmailCampaignForm, EmailCampaignStatus } from '@/types/emailCampaign';

export const emailCampaignKeys = {
  all: ['email-campaigns'] as const,
  list: () => [...emailCampaignKeys.all, 'list'] as const,
  detail: (id: string) => [...emailCampaignKeys.all, 'detail', id] as const,
  audience: (id: string, key: string) => [...emailCampaignKeys.all, 'audience', id, key] as const,
};

const isMoving = (status: EmailCampaignStatus | undefined) => status === 'sending' || status === 'scheduled';

export const useEmailCampaigns = () =>
  useQuery({
    queryKey: emailCampaignKeys.list(),
    queryFn: () => emailCampaignsService.getAll(),
    refetchInterval: (query) => (query.state.data?.some((c) => isMoving(c.status)) ? 30_000 : false),
  });

export const useEmailCampaign = (id: string) =>
  useQuery({
    queryKey: emailCampaignKeys.detail(id),
    queryFn: () => emailCampaignsService.getOne(id),
    refetchInterval: (query) => (isMoving(query.state.data?.status) ? 15_000 : false),
    // Volver a la pestaña no debe pisar lo que se está escribiendo.
    refetchOnWindowFocus: (query) => query.state.data?.status !== 'draft',
  });

/** `key` cambia con el filtro YA guardado: el servidor cuenta con lo que tiene en la base. */
export const useEmailAudience = (id: string, key: string, enabled: boolean) =>
  useQuery({
    queryKey: emailCampaignKeys.audience(id, key),
    queryFn: () => emailCampaignsService.getAudience(id),
    enabled,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });

/** Toda acción devuelve el correo completo: se guarda tal cual, sin volver a pedirlo. */
const useStoreDetail = () => {
  const queryClient = useQueryClient();
  return (detail: EmailCampaignDetail) => {
    queryClient.setQueryData(emailCampaignKeys.detail(detail.id), detail);
    void queryClient.invalidateQueries({ queryKey: emailCampaignKeys.list() });
  };
};

export const useCreateEmailCampaign = () => {
  const store = useStoreDetail();
  return useMutation({ mutationFn: (name: string) => emailCampaignsService.create(name), onSuccess: store });
};

export const useUpdateEmailCampaign = (id: string) => {
  const store = useStoreDetail();
  return useMutation({ mutationFn: (form: EmailCampaignForm) => emailCampaignsService.update(id, form), onSuccess: store });
};

export const useDeleteEmailCampaign = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => emailCampaignsService.remove(id),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: emailCampaignKeys.detail(id) });
      return queryClient.invalidateQueries({ queryKey: emailCampaignKeys.list() });
    },
  });
};

export const useUploadEmailCampaignImage = (id: string) => {
  const store = useStoreDetail();
  return useMutation({ mutationFn: (file: File) => emailCampaignsService.uploadImage(id, file), onSuccess: store });
};

export const useSendEmailCampaignTest = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (emails: string[]) => emailCampaignsService.sendTest(id, emails),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: emailCampaignKeys.detail(id) }),
  });
};

export const useLaunchEmailCampaign = (id: string) => {
  const store = useStoreDetail();
  return useMutation({
    mutationFn: ({ total, scheduledAt }: { total: number; scheduledAt?: string }) =>
      emailCampaignsService.launch(id, total, scheduledAt),
    onSuccess: store,
  });
};

export const useMoveEmailCampaign = (id: string) => {
  const store = useStoreDetail();
  return useMutation({
    mutationFn: (action: 'pause' | 'resume' | 'cancel') => emailCampaignsService.move(id, action),
    onSuccess: store,
  });
};
