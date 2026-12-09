// Pausa de inventario para auditoría (Operaciones, 8-dic-2026): estado de la
// sucursal, pausar, ver lo vendido y liberar.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inventoryPauseService } from '@/services/inventoryPause.service';
import { inventoryKeys } from '@/hooks/useInventory';

export const inventoryPauseKeys = {
  all: ['inventory-pause'] as const,
  status: (branchId: string) => [...inventoryPauseKeys.all, 'status', branchId] as const,
  sales: (branchId: string) => [...inventoryPauseKeys.all, 'sales', branchId] as const,
  preview: (branchId: string) => [...inventoryPauseKeys.all, 'preview', branchId] as const,
};

/**
 * Estado de la pausa. Sin reintentos: con un servidor que aún no tiene la ruta
 * la pantalla simplemente no muestra la función. En pausa se vuelve a consultar
 * cada 30 s (lo vendido cambia con cada cobro de la caja).
 */
export function useInventoryPause(branchId: string | null) {
  return useQuery({
    queryKey: inventoryPauseKeys.status(branchId || ''),
    queryFn: () => inventoryPauseService.getStatus(branchId!),
    enabled: !!branchId,
    staleTime: 15 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
    refetchInterval: (query) => (query.state.data?.active ? 30 * 1000 : false),
  });
}

export function useInventoryPauseSales(branchId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: inventoryPauseKeys.sales(branchId || ''),
    queryFn: () => inventoryPauseService.getSales(branchId!),
    enabled: !!branchId && enabled,
    staleTime: 0,
    gcTime: 60 * 1000,
    retry: false,
  });
}

export function useInventoryPauseReleasePreview(branchId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: inventoryPauseKeys.preview(branchId || ''),
    queryFn: () => inventoryPauseService.getReleasePreview(branchId!),
    enabled: !!branchId && enabled,
    staleTime: 0,
    gcTime: 60 * 1000,
    retry: false,
  });
}

export function useStartInventoryPause() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ branchId, note }: { branchId: string; note?: string }) =>
      inventoryPauseService.start(branchId, note),
    onSuccess: (status, { branchId }) => {
      queryClient.setQueryData(inventoryPauseKeys.status(branchId), status);
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
    },
  });
}

export function useReleaseInventoryPause() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (branchId: string) => inventoryPauseService.release(branchId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryPauseKeys.all });
      // Las existencias y el kardex cambian al liberar.
      queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
    },
  });
}
