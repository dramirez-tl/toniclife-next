// useInventory.ts - React Query hooks for Inventory Management
// Ref: TONIC_LIFE_2.0_MASTER.md - Sección 5.2 Módulo Productos e Inventario

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { inventoryService } from '@/services/inventory.service';
import { kitAvailabilityKeys } from './useKitAvailability';
import type {
  BranchStockQueryDto,
  MovementScope,
  KardexQueryDto,
  PromoDeliveriesQueryDto,
  TransferQueryDto,
  CreateTransferDto,
  ApproveTransferDto,
  CancelTransferDto,
  AdjustmentQueryDto,
  CreateAdjustmentDto,
  UpdateAdjustmentDto,
  SubmitAdjustmentDto,
  ApproveAdjustmentDto,
  RejectAdjustmentDto,
  ApplyAdjustmentDto,
  UpdateStockSettingsDto,
  MovementQueryDto,
  CreateMovementDto,
  ApplyTransferPayload,
  ResolveTransferDiscrepanciesPayload,
  EnableBranchCatalogDto,
  SetProductBranchBlockDto,
} from '@/types/inventory';
import { productKeys } from '@/hooks/useProducts';

// ================================
// QUERY KEYS
// ================================

export const inventoryKeys = {
  all: ['inventory'] as const,
  // Stock
  stock: () => [...inventoryKeys.all, 'stock'] as const,
  branchStock: (branchId: string, query?: BranchStockQueryDto) =>
    [...inventoryKeys.stock(), 'branch', branchId, query] as const,
  productStock: (productId: string) =>
    [...inventoryKeys.stock(), 'product', productId] as const,
  // Todas las sucursales (sumado por producto). Cuelgan de stock() para que
  // cualquier movimiento que invalide las existencias las refresque también.
  consolidatedStock: (query?: BranchStockQueryDto) =>
    [...inventoryKeys.stock(), 'consolidated', query] as const,
  consolidatedStockStats: (query?: BranchStockQueryDto) =>
    [...inventoryKeys.stock(), 'consolidated-stats', query] as const,
  // Kardex
  kardex: () => [...inventoryKeys.all, 'kardex'] as const,
  productKardex: (productId: string, query?: KardexQueryDto) =>
    [...inventoryKeys.kardex(), productId, query] as const,
  // Entregas de una clave de promoción. Cuelgan de kardex() para refrescarse
  // junto con él.
  promoDeliveries: (productId: string, query?: PromoDeliveriesQueryDto) =>
    [...inventoryKeys.kardex(), 'promo-deliveries', productId, query] as const,
  // Transfers
  transfers: () => [...inventoryKeys.all, 'transfers'] as const,
  transfersList: (query?: TransferQueryDto) =>
    [...inventoryKeys.transfers(), 'list', query] as const,
  transferDetail: (id: string) =>
    [...inventoryKeys.transfers(), 'detail', id] as const,
  // Summary
  summary: () => [...inventoryKeys.all, 'summary'] as const,
  // Movements (Entradas/Salidas)
  movements: () => [...inventoryKeys.all, 'movements'] as const,
  movementsList: (query?: MovementQueryDto) =>
    [...inventoryKeys.movements(), 'list', query] as const,
  movementDetail: (id: string) =>
    [...inventoryKeys.movements(), 'detail', id] as const,
  // Adjustments
  adjustments: () => [...inventoryKeys.all, 'adjustments'] as const,
  adjustmentsList: (query?: AdjustmentQueryDto) =>
    [...inventoryKeys.adjustments(), 'list', query] as const,
  adjustmentDetail: (id: string) =>
    [...inventoryKeys.adjustments(), 'detail', id] as const,
  branchPosLock: (branchId: string) =>
    [...inventoryKeys.all, 'branch-pos-lock', branchId] as const,
  // Stats
  branchStockStats: (branchId: string, query?: BranchStockQueryDto) =>
    [...inventoryKeys.stock(), 'stats', branchId, query] as const,
  movementStats: (query?: MovementQueryDto) =>
    [...inventoryKeys.movements(), 'stats', query] as const,
  transferStats: (query?: TransferQueryDto) =>
    [...inventoryKeys.transfers(), 'stats', query] as const,
  adjustmentStats: (query?: AdjustmentQueryDto) =>
    [...inventoryKeys.adjustments(), 'stats', query] as const,
  // Catálogo POS por sucursal
  branchCatalogCoverage: () => [...inventoryKeys.all, 'branch-catalog-coverage'] as const,
  branchCatalogPreviews: () => [...inventoryKeys.all, 'branch-catalog-preview'] as const,
  branchCatalogPreview: (branchId: string, dto: EnableBranchCatalogDto | null) =>
    [...inventoryKeys.branchCatalogPreviews(), branchId, dto] as const,
};

// ================================
// INVENTORY SUMMARY
// ================================

export function useInventorySummary() {
  return useQuery({
    queryKey: inventoryKeys.summary(),
    queryFn: () => inventoryService.getInventorySummary(),
    staleTime: 60 * 1000, // 1 minute
  });
}

// ================================
// STOCK QUERIES
// ================================

export function useBranchStock(branchId: string | null, query: BranchStockQueryDto = {}) {
  return useQuery({
    queryKey: inventoryKeys.branchStock(branchId || '', query),
    queryFn: () => inventoryService.getBranchStock(branchId!, query),
    enabled: !!branchId,
    staleTime: 30 * 1000, // 30 seconds
  });
}

/**
 * Trae TODOS los productos con stock de una sucursal (todas las páginas).
 * Para iniciar un conteo físico completo en Ajustes › Nuevo.
 */
export function useAllBranchStock(branchId: string | null, forMovement?: MovementScope) {
  return useQuery({
    queryKey: [...inventoryKeys.stock(), 'branch-all', branchId || '', forMovement ?? 'all'] as const,
    queryFn: () => inventoryService.getAllBranchStock(branchId!, forMovement),
    enabled: !!branchId,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

/** Existencias de todas las sucursales, un renglón por producto. */
export function useConsolidatedStock(query: BranchStockQueryDto = {}, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.consolidatedStock(query),
    queryFn: () => inventoryService.getConsolidatedStock(query),
    enabled,
    staleTime: 30 * 1000, // 30 seconds
  });
}

/** Tarjetas de la vista de todas las sucursales. */
export function useConsolidatedStockStats(query: BranchStockQueryDto = {}, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.consolidatedStockStats(query),
    queryFn: () => inventoryService.getConsolidatedStockStats(query),
    enabled,
    staleTime: 30 * 1000,
  });
}

export function useProductStock(productId: string | null) {
  return useQuery({
    queryKey: inventoryKeys.productStock(productId || ''),
    queryFn: () => inventoryService.getProductStock(productId!),
    enabled: !!productId,
    staleTime: 30 * 1000,
  });
}

export function useUpdateStockSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      branchId,
      productId,
      dto,
    }: {
      branchId: string;
      productId: string;
      dto: UpdateStockSettingsDto;
    }) => inventoryService.updateStockSettings(branchId, productId, dto),
    onSuccess: (_, { productId }) => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.productStock(productId) });
    },
  });
}

/** Apagar / encender la venta de un producto en una sucursal (mig 184); refresca la disponibilidad del kit. */
export function useSetProductBranchBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      branchId,
      productId,
      dto,
    }: {
      branchId: string;
      productId: string;
      dto: SetProductBranchBlockDto;
    }) => inventoryService.setProductBranchBlock(branchId, productId, dto),
    onSuccess: (_, { productId }) => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.productStock(productId) });
      queryClient.invalidateQueries({ queryKey: kitAvailabilityKeys.all });
    },
  });
}

// ================================
// KARDEX QUERIES
// ================================

export function useKardex(productId: string | null, query: KardexQueryDto = {}) {
  return useQuery({
    queryKey: inventoryKeys.productKardex(productId || '', query),
    queryFn: () => inventoryService.getKardex(productId!, query),
    enabled: !!productId,
    staleTime: 30 * 1000,
  });
}

/** Entregas de una clave de promoción (solo consulta). */
export function usePromoDeliveries(
  productId: string | null,
  query: PromoDeliveriesQueryDto = {},
) {
  return useQuery({
    queryKey: inventoryKeys.promoDeliveries(productId || '', query),
    queryFn: () => inventoryService.getPromoDeliveries(productId!, query),
    enabled: !!productId,
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
  });
}

// ================================
// TRANSFER QUERIES & MUTATIONS
// ================================

export function useTransfers(query: TransferQueryDto = {}) {
  return useQuery({
    queryKey: inventoryKeys.transfersList(query),
    queryFn: () => inventoryService.getTransfers(query),
    staleTime: 30 * 1000,
  });
}

export function useTransfer(id: string | null) {
  return useQuery({
    queryKey: inventoryKeys.transferDetail(id || ''),
    queryFn: () => inventoryService.getTransfer(id!),
    enabled: !!id,
    staleTime: 30 * 1000,
  });
}

export function useCreateTransfer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTransferDto) => inventoryService.createTransfer(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.transfers() });
    },
  });
}

export function useApproveTransfer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ApproveTransferDto }) =>
      inventoryService.approveTransfer(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.transferDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.transfers() });
    },
  });
}

export function useCancelTransfer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: CancelTransferDto }) =>
      inventoryService.cancelTransfer(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.transferDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.transfers() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
    },
  });
}

export function useRejectTransfer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { reason: string } }) =>
      inventoryService.rejectTransfer(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.transferDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.transfers() });
    },
  });
}

export function useApplyTransfer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload?: ApplyTransferPayload }) =>
      inventoryService.applyTransfer(id, payload),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.transferDetail(id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.transfers() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
    },
  });
}

/**
 * Aclarar diferencias de un traspaso ya recibido (mueve existencias del
 * destino o del origen): refresca el traspaso, la lista, existencias y kardex.
 */
export function useResolveTransferDiscrepancies() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: ResolveTransferDiscrepanciesPayload;
    }) => inventoryService.resolveTransferDiscrepancies(id, payload),
    onSuccess: (transfer, { id }) => {
      queryClient.setQueryData(inventoryKeys.transferDetail(id), transfer);
      queryClient.invalidateQueries({ queryKey: inventoryKeys.transfers() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.kardex() });
    },
  });
}

// ================================
// MOVEMENT QUERIES & MUTATIONS (Entradas/Salidas)
// ================================

export function useMovements(query: MovementQueryDto = {}) {
  return useQuery({
    queryKey: inventoryKeys.movementsList(query),
    queryFn: () => inventoryService.getMovements(query),
    staleTime: 30 * 1000,
  });
}

export function useMovement(id: string | null) {
  return useQuery({
    queryKey: inventoryKeys.movementDetail(id || ''),
    queryFn: () => inventoryService.getMovement(id!),
    enabled: !!id,
    staleTime: 30 * 1000,
  });
}

export function useCreateMovement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateMovementDto) => inventoryService.createMovement(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.movements() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
    },
  });
}

export function useApproveMovement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, notes }: { id: string; notes?: string }) =>
      inventoryService.approveMovement(id, notes),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.movementDetail(variables.id) });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.movements() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
    },
  });
}

export function useRejectMovement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      inventoryService.rejectMovement(id, reason),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.movementDetail(variables.id) });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.movements() });
    },
  });
}

// ================================
// ADJUSTMENT QUERIES & MUTATIONS
// ================================

export function useAdjustments(query: AdjustmentQueryDto = {}) {
  return useQuery({
    queryKey: inventoryKeys.adjustmentsList(query),
    queryFn: () => inventoryService.getAdjustments(query),
    staleTime: 30 * 1000,
  });
}

export function useAdjustment(id: string | null) {
  return useQuery({
    queryKey: inventoryKeys.adjustmentDetail(id || ''),
    queryFn: () => inventoryService.getAdjustment(id!),
    enabled: !!id,
    staleTime: 30 * 1000,
  });
}

/**
 * Estado de bloqueo del POS por inventario de una sucursal. Refresca cada 20s
 * para reflejar cambios (el admin no recibe el evento websocket del POS).
 */
export function useBranchPosLock(
  branchId: string | null,
  options?: { refetchInterval?: number },
) {
  return useQuery({
    queryKey: inventoryKeys.branchPosLock(branchId || ''),
    queryFn: () => inventoryService.getBranchPosLock(branchId!),
    enabled: !!branchId,
    staleTime: 10 * 1000,
    refetchInterval: options?.refetchInterval ?? 20 * 1000,
  });
}

export function useLockBranchPos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (branchId: string) => inventoryService.lockBranchPos(branchId),
    onSuccess: (_, branchId) => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.branchPosLock(branchId) });
    },
  });
}

export function useUnlockBranchPos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (branchId: string) => inventoryService.unlockBranchPos(branchId),
    onSuccess: (_, branchId) => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.branchPosLock(branchId) });
    },
  });
}

export function useForceUnlockBranchPos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (branchId: string) => inventoryService.forceUnlockBranchPos(branchId),
    onSuccess: (_, branchId) => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.branchPosLock(branchId) });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
    },
  });
}

export function useCreateAdjustment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateAdjustmentDto) => inventoryService.createAdjustment(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
    },
  });
}

export function useUpdateAdjustment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateAdjustmentDto }) =>
      inventoryService.updateAdjustment(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.adjustmentDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
    },
  });
}

export function useSubmitAdjustment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: SubmitAdjustmentDto }) =>
      inventoryService.submitAdjustment(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.adjustmentDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
    },
  });
}

export function useApproveAdjustment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ApproveAdjustmentDto }) =>
      inventoryService.approveAdjustment(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.adjustmentDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
    },
  });
}

export function useRejectAdjustment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: RejectAdjustmentDto }) =>
      inventoryService.rejectAdjustment(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.adjustmentDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
    },
  });
}

export function useApplyAdjustment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ApplyAdjustmentDto }) =>
      inventoryService.applyAdjustment(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.adjustmentDetail(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
    },
  });
}

export function useCancelAdjustment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => inventoryService.cancelAdjustment(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({
        queryKey: inventoryKeys.adjustmentDetail(id),
      });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.adjustments() });
    },
  });
}

// ================================
// STATS QUERIES (conteo por estado en 1 llamada agregada)
// ================================

export function useBranchStockStats(
  branchId: string | null,
  query: BranchStockQueryDto = {},
) {
  return useQuery({
    queryKey: inventoryKeys.branchStockStats(branchId || '', query),
    queryFn: () => inventoryService.getBranchStockStats(branchId!, query),
    enabled: !!branchId,
    staleTime: 30 * 1000,
  });
}

export function useMovementStats(query: MovementQueryDto = {}, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.movementStats(query),
    queryFn: () => inventoryService.getMovementStats(query),
    enabled,
    staleTime: 30 * 1000,
  });
}

export function useTransferStats(query: TransferQueryDto = {}) {
  return useQuery({
    queryKey: inventoryKeys.transferStats(query),
    queryFn: () => inventoryService.getTransferStats(query),
    staleTime: 30 * 1000,
  });
}

export function useAdjustmentStats(query: AdjustmentQueryDto = {}) {
  return useQuery({
    queryKey: inventoryKeys.adjustmentStats(query),
    queryFn: () => inventoryService.getAdjustmentStats(query),
    staleTime: 30 * 1000,
  });
}

// ================================
// CATÁLOGO POS POR SUCURSAL
// ================================

/** Cobertura del catálogo POS por sucursal (el API la cachea 60 s). */
export function useBranchCatalogCoverage(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: inventoryKeys.branchCatalogCoverage(),
    queryFn: () => inventoryService.getBranchCatalogCoverage(),
    enabled: options?.enabled ?? true,
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });
}

/**
 * Vista previa de "Habilitar catálogo" (POST con dryRun: true, no escribe).
 * Va como query para que cada cambio de parámetros traiga su propio resultado
 * y no se mezclen respuestas viejas. Sin reintentos: un 400 es de validación.
 */
export function useBranchCatalogPreview(branchId: string | null, dto: EnableBranchCatalogDto | null) {
  return useQuery({
    queryKey: inventoryKeys.branchCatalogPreview(branchId ?? '', dto),
    queryFn: () => inventoryService.enableBranchCatalog(branchId!, { ...dto!, dryRun: true }),
    enabled: !!branchId && !!dto,
    staleTime: 15 * 1000,
    gcTime: 60 * 1000,
    retry: false,
  });
}

/** Habilita el catálogo. Solo con `dryRun: false` cambia algo (y ahí invalida). */
export function useEnableBranchCatalog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ branchId, dto }: { branchId: string; dto: EnableBranchCatalogDto }) =>
      inventoryService.enableBranchCatalog(branchId, dto),
    onSuccess: (_, { dto }) => {
      if (dto.dryRun !== false) return; // vista previa: no cambió nada
      queryClient.invalidateQueries({ queryKey: inventoryKeys.branchCatalogCoverage() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.branchCatalogPreviews() });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.stock() });
      queryClient.invalidateQueries({ queryKey: productKeys.all });
    },
  });
}

// ================================
// EXPORT MUTATIONS (descarga CSV)
// ================================

export function useExportBranchStock() {
  return useMutation({
    mutationFn: ({
      branchId,
      query,
      filename,
    }: {
      branchId: string;
      query?: BranchStockQueryDto;
      filename?: string;
    }) => inventoryService.exportBranchStock(branchId, query, filename),
  });
}

export function useExportConsolidatedStock() {
  return useMutation({
    mutationFn: ({
      query,
      filename,
    }: {
      query?: BranchStockQueryDto;
      filename?: string;
    } = {}) => inventoryService.exportConsolidatedStock(query, filename),
  });
}

/** Descarga el Excel de un producto sucursal por sucursal. */
export function useDownloadProductBranchesXlsx() {
  return useMutation({
    mutationFn: ({ productId, filename }: { productId: string; filename: string }) =>
      inventoryService.downloadProductBranchesXlsx(productId, filename),
  });
}

export function useExportMovements() {
  return useMutation({
    mutationFn: ({
      query,
      filename,
    }: {
      query?: MovementQueryDto;
      filename?: string;
    } = {}) => inventoryService.exportMovements(query, filename),
  });
}

export function useExportTransfers() {
  return useMutation({
    mutationFn: (query: TransferQueryDto = {}) =>
      inventoryService.exportTransfers(query),
  });
}

export function useExportAdjustments() {
  return useMutation({
    mutationFn: (query: AdjustmentQueryDto = {}) =>
      inventoryService.exportAdjustments(query),
  });
}
