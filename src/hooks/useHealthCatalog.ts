// hooks/useHealthCatalog.ts — Admin › Evaluación de salud (catálogo de salud).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { healthCatalogService } from '@/services/health-catalog.service';
import type { HealthCatalogBulkRow, HealthCatalogInput, HealthPreviewInput } from '@/types/health-catalog';

export const healthCatalogKeys = {
  all: ['health-catalog'] as const,
  status: () => [...healthCatalogKeys.all, 'status'] as const,
  questions: () => [...healthCatalogKeys.all, 'questions'] as const,
  lists: () => [...healthCatalogKeys.all, 'list'] as const,
  list: (countryId: string) => [...healthCatalogKeys.lists(), countryId] as const,
  productSearches: () => [...healthCatalogKeys.all, 'products'] as const,
  productSearch: (search: string) => [...healthCatalogKeys.productSearches(), search] as const,
};

/** Interruptores, modelo y gasto de IA de hoy. */
export const useHealthEvalStatus = () =>
  useQuery({
    queryKey: healthCatalogKeys.status(),
    queryFn: () => healthCatalogService.getStatus(),
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
  });

/** Preguntas y opciones de la evaluación (cambian solo por SQL). */
export const useHealthQuestions = () =>
  useQuery({
    queryKey: healthCatalogKeys.questions(),
    queryFn: () => healthCatalogService.getQuestions(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

/** Catálogo de salud con precio, diferencia y existencias del país. */
export const useHealthCatalog = (countryId: string | null, enabled = true) =>
  useQuery({
    queryKey: healthCatalogKeys.list(countryId ?? ''),
    queryFn: () => healthCatalogService.list(countryId as string),
    enabled: enabled && !!countryId,
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
    // Sin la migración el API contesta 503 (HEALTH_PENDING): reintentar no lo arregla.
    retry: false,
  });

/** Productos para agregar (desde 2 letras). */
export const useHealthProductSearch = (search: string, enabled = true) => {
  const term = search.trim();
  return useQuery({
    queryKey: healthCatalogKeys.productSearch(term),
    queryFn: () => healthCatalogService.searchProducts(term),
    enabled: enabled && term.length >= 2,
    staleTime: 30 * 1000,
    gcTime: 2 * 60 * 1000,
    retry: false,
  });
};

export const useSaveHealthCatalogItem = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, input }: { productId: string; input: HealthCatalogInput }) =>
      healthCatalogService.save(productId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: healthCatalogKeys.lists() });
      queryClient.invalidateQueries({ queryKey: healthCatalogKeys.productSearches() });
    },
  });
};

export const useRemoveHealthCatalogItem = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (productId: string) => healthCatalogService.remove(productId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: healthCatalogKeys.lists() });
      queryClient.invalidateQueries({ queryKey: healthCatalogKeys.productSearches() });
    },
  });
};

export const useBulkHealthCatalog = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rows: HealthCatalogBulkRow[]) => healthCatalogService.bulk(rows),
    onSuccess: (result) => {
      // Con errores no se guardó nada: no hay qué refrescar.
      if (result.errors.length > 0) return;
      queryClient.invalidateQueries({ queryKey: healthCatalogKeys.lists() });
      queryClient.invalidateQueries({ queryKey: healthCatalogKeys.productSearches() });
    },
  });
};

/** Probar un perfil de respuestas. No guarda nada; con IA la consulta tiene costo. */
export const useHealthPreview = () =>
  useMutation({
    mutationFn: (input: HealthPreviewInput) => healthCatalogService.preview(input),
  });
