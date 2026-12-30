// useViaticos.ts - Hooks de React Query del módulo de viáticos.
// Misma convención que useSupplies.ts: key factory + queries + mutations que
// invalidan. Los toasts se disparan desde el componente.

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { renderPdfFirstPage } from '@/lib/pdf-thumbnail';
import { viaticosService } from '@/services/viaticos.service';
import type {
  ApproveViaticoDto,
  CancelViaticoDto,
  CreateViaticoDto,
  RejectViaticoDto,
  SaveViaticoItemProofsDto,
  SubmitViaticoProofDto,
  UpdateViaticoDto,
  Viatico,
  ViaticoFileKind,
  ViaticoQueryParams,
} from '@/types/viaticos';

export const viaticoKeys = {
  all: ['viaticos'] as const,
  lists: () => [...viaticoKeys.all, 'list'] as const,
  list: (params: ViaticoQueryParams) => [...viaticoKeys.lists(), params] as const,
  details: () => [...viaticoKeys.all, 'detail'] as const,
  detail: (id: string) => [...viaticoKeys.details(), id] as const,
  summary: () => [...viaticoKeys.all, 'summary'] as const,
  concepts: () => [...viaticoKeys.all, 'concepts'] as const,
  fileUrls: () => [...viaticoKeys.all, 'file-url'] as const,
  fileUrl: (id: string, fileId: string) => [...viaticoKeys.fileUrls(), id, fileId] as const,
  fileThumbs: () => [...viaticoKeys.all, 'file-thumb'] as const,
  fileThumb: (id: string, fileId: string) => [...viaticoKeys.fileThumbs(), id, fileId] as const,
};

export function useViaticos(params: ViaticoQueryParams = {}) {
  return useQuery({
    queryKey: viaticoKeys.list(params),
    queryFn: () => viaticosService.list(params),
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });
}

export function useViatico(id: string | undefined) {
  return useQuery({
    queryKey: viaticoKeys.detail(id ?? ''),
    queryFn: () => viaticosService.getById(id as string),
    enabled: !!id,
    staleTime: 15 * 1000,
  });
}

export function useViaticoSummary() {
  return useQuery({
    queryKey: viaticoKeys.summary(),
    queryFn: () => viaticosService.getSummary(),
    staleTime: 30 * 1000,
  });
}

/** Catálogo de conceptos (cambia solo con un deploy del API). */
export function useViaticoConcepts() {
  return useQuery({
    queryKey: viaticoKeys.concepts(),
    queryFn: () => viaticosService.getConcepts(),
    staleTime: 10 * 60 * 1000,
  });
}

/** La consulta de la URL firmada: la comparten la miniatura, el visor y la miniatura de los PDF. */
function fileUrlQuery(id: string, fileId: string) {
  return {
    queryKey: viaticoKeys.fileUrl(id, fileId),
    queryFn: () => viaticosService.getFileUrl(id, fileId),
    staleTime: 8 * 60 * 1000,
    gcTime: 9 * 60 * 1000,
  };
}

/**
 * URL firmada de un comprobante, para la miniatura y la ventana del visor.
 * El API la firma por 10 min: aquí se da por vieja a los 8, así que quien la
 * vuelva a necesitar (abrir el visor) pide una nueva antes de que venza. No se
 * renueva sola: una imagen ya pintada no la necesita y volvería a descargarse.
 */
export function useViaticoFileUrl(id: string | undefined, fileId: string | undefined, enabled = true) {
  return useQuery({
    ...fileUrlQuery(id ?? '', fileId ?? ''),
    enabled: enabled && !!id && !!fileId,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/**
 * Miniatura de la primera hoja de un comprobante en PDF (imagen lista para un
 * <img>). Se dibuja una sola vez en el navegador y se guarda 30 min: volver a la
 * pantalla no la repite. Si el PDF no se puede leer queda en error, sin
 * reintentos: la casilla se queda con la ficha «PDF».
 */
export function useViaticoPdfThumb(id: string | undefined, fileId: string | undefined, enabled = true) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: viaticoKeys.fileThumb(id ?? '', fileId ?? ''),
    queryFn: async ({ signal }) => {
      const { url } = await queryClient.fetchQuery(fileUrlQuery(id as string, fileId as string));
      return renderPdfFirstPage(url, { signal });
    },
    enabled: enabled && !!id && !!fileId,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return (id?: string) => {
    void queryClient.invalidateQueries({ queryKey: viaticoKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: viaticoKeys.summary() });
    if (id) void queryClient.invalidateQueries({ queryKey: viaticoKeys.detail(id) });
  };
}

export function useCreateViatico() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (dto: CreateViaticoDto) => viaticosService.create(dto),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateViatico() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateViaticoDto }) =>
      viaticosService.update(id, dto),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useCancelViatico() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto?: CancelViaticoDto }) =>
      viaticosService.cancel(id, dto),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useApproveViatico() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto?: ApproveViaticoDto }) =>
      viaticosService.approve(id, dto),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useRejectViatico() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: RejectViaticoDto }) =>
      viaticosService.reject(id, dto),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

// ---- Comprobación (mig 158) ----
// Las mutaciones regresan la solicitud completa: se escribe directo en el
// caché del detalle (la pantalla abierta se actualiza sin otro GET) y se
// refrescan listados y resumen.

function useApplyDetail() {
  const queryClient = useQueryClient();
  return (data: Viatico) => {
    queryClient.setQueryData(viaticoKeys.detail(data.id), data);
    void queryClient.invalidateQueries({ queryKey: viaticoKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: viaticoKeys.summary() });
  };
}

export function useUploadViaticoFiles() {
  const apply = useApplyDetail();
  return useMutation({
    mutationFn: ({
      id,
      kind,
      files,
      itemId,
    }: {
      id: string;
      kind: ViaticoFileKind;
      files: File[];
      /** Gasto al que pertenecen; sin él son comprobantes generales. */
      itemId?: string;
    }) => viaticosService.uploadFiles(id, kind, files, itemId),
    onSuccess: apply,
  });
}

/** Lo gastado por gasto y los gastos no previstos (la "caja chica" del viático). */
export function useSaveViaticoItemProofs() {
  const apply = useApplyDetail();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: SaveViaticoItemProofsDto }) =>
      viaticosService.saveItemProofs(id, dto),
    onSuccess: apply,
  });
}

export function useDeleteViaticoFile() {
  const apply = useApplyDetail();
  return useMutation({
    mutationFn: ({ id, fileId }: { id: string; fileId: string }) => viaticosService.deleteFile(id, fileId),
    onSuccess: apply,
  });
}

export function useSubmitViaticoProof() {
  const apply = useApplyDetail();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: SubmitViaticoProofDto }) => viaticosService.submitProof(id, dto),
    onSuccess: apply,
  });
}

export function useVerifyViaticoProof() {
  const apply = useApplyDetail();
  return useMutation({
    mutationFn: ({ id, notes }: { id: string; notes?: string }) => viaticosService.verifyProof(id, notes),
    onSuccess: apply,
  });
}

export function useReturnViaticoProof() {
  const apply = useApplyDetail();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => viaticosService.returnProof(id, reason),
    onSuccess: apply,
  });
}
