// Materia prima y producción (API /raw-materials, mig 234): almacenes,
// catálogo, existencias por lote, movimientos, traspasos, inventario físico y
// producto terminado.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rawMaterialsService } from '@/services/rawMaterials.service';
import type {
  RawCountInput,
  RawCountLineInput,
  RawCountsQuery,
  RawKardexQuery,
  RawLotUpdate,
  RawLotsQuery,
  RawMaterialInput,
  RawMaterialUpdate,
  RawMaterialsListQuery,
  RawMovementInput,
  RawMovementsQuery,
  RawStockQuery,
  RawSupplierInput,
  RawSuppliersQuery,
  RawTransferInput,
  RawTransferReceiveInput,
  RawTransfersQuery,
} from '@/types/raw-materials';

export const rawMaterialKeys = {
  all: ['raw-materials'] as const,
  warehouses: () => [...rawMaterialKeys.all, 'warehouses'] as const,
  items: () => [...rawMaterialKeys.all, 'items'] as const,
  itemList: (params: RawMaterialsListQuery) => [...rawMaterialKeys.items(), 'list', params] as const,
  itemLookup: (search: string) => [...rawMaterialKeys.items(), 'lookup', search] as const,
  item: (id: string) => [...rawMaterialKeys.items(), 'detail', id] as const,
  suppliers: () => [...rawMaterialKeys.all, 'suppliers'] as const,
  supplierList: (params: RawSuppliersQuery) => [...rawMaterialKeys.suppliers(), params] as const,
  productLookup: (search: string) => [...rawMaterialKeys.all, 'products', search] as const,
  // Todo lo que cambia cuando se mueve existencia cuelga de «inventory».
  inventory: () => [...rawMaterialKeys.all, 'inventory'] as const,
  stock: (params: RawStockQuery) => [...rawMaterialKeys.inventory(), 'stock', params] as const,
  lots: (params: RawLotsQuery) => [...rawMaterialKeys.inventory(), 'lots', params] as const,
  kardex: (params: RawKardexQuery) => [...rawMaterialKeys.inventory(), 'kardex', params] as const,
  movements: (params: RawMovementsQuery) => [...rawMaterialKeys.inventory(), 'movements', params] as const,
  movement: (id: string) => [...rawMaterialKeys.inventory(), 'movement', id] as const,
  transfers: (params: RawTransfersQuery) => [...rawMaterialKeys.inventory(), 'transfers', params] as const,
  transfer: (id: string) => [...rawMaterialKeys.inventory(), 'transfer', id] as const,
  countLists: () => [...rawMaterialKeys.inventory(), 'counts'] as const,
  counts: (params: RawCountsQuery) => [...rawMaterialKeys.countLists(), params] as const,
  count: (id: string) => [...rawMaterialKeys.inventory(), 'count', id] as const,
  finishedGoods: (warehouseId: string) => [...rawMaterialKeys.all, 'finished-goods', warehouseId] as const,
};

const LIST_STALE = 30 * 1000;
const LIST_GC = 5 * 60 * 1000;

// ---------------------------------------------------------------------------
// Almacenes y catálogos
// ---------------------------------------------------------------------------

/**
 * Almacenes que ve el usuario, etiquetas y la fecha de negocio. Sin reintentos:
 * con el módulo sin habilitar (503) la pantalla lo dice de inmediato.
 */
export function useRawWarehouses() {
  return useQuery({
    queryKey: rawMaterialKeys.warehouses(),
    queryFn: () => rawMaterialsService.getWarehouses(),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
}

export function useRawMaterialItems(params: RawMaterialsListQuery, enabled = true) {
  return useQuery({
    queryKey: rawMaterialKeys.itemList(params),
    queryFn: () => rawMaterialsService.getItems(params),
    enabled,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

export function useRawMaterialLookup(search: string, enabled = true) {
  return useQuery({
    queryKey: rawMaterialKeys.itemLookup(search.trim()),
    queryFn: () => rawMaterialsService.lookupItems(search),
    enabled,
    staleTime: 60 * 1000,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

/** Un insumo por id (para abrir el kardex o la ficha desde un enlace). */
export function useRawMaterialItem(id: string | null) {
  return useQuery({
    queryKey: rawMaterialKeys.item(id ?? ''),
    queryFn: () => rawMaterialsService.getItem(id!),
    enabled: !!id,
    staleTime: 60 * 1000,
    gcTime: LIST_GC,
  });
}

export function useCreateRawMaterial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: RawMaterialInput) => rawMaterialsService.createItem(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.items() });
    },
  });
}

export function useUpdateRawMaterial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: RawMaterialUpdate }) => rawMaterialsService.updateItem(id, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.items() });
      // El nombre, la unidad y el mínimo salen en existencias y lotes.
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

export function useRawSuppliers(params: RawSuppliersQuery, enabled = true) {
  return useQuery({
    queryKey: rawMaterialKeys.supplierList(params),
    queryFn: () => rawMaterialsService.getSuppliers(params),
    enabled,
    staleTime: 60 * 1000,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

export function useCreateRawSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: RawSupplierInput) => rawMaterialsService.createSupplier(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.suppliers() });
    },
  });
}

export function useUpdateRawSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: Partial<RawSupplierInput> }) =>
      rawMaterialsService.updateSupplier(id, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.suppliers() });
    },
  });
}

export function useFinishedProductLookup(search: string) {
  const term = search.trim();
  return useQuery({
    queryKey: rawMaterialKeys.productLookup(term),
    queryFn: () => rawMaterialsService.lookupProducts(term),
    enabled: term.length >= 2,
    staleTime: 60 * 1000,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

// ---------------------------------------------------------------------------
// Existencias, lotes y kardex
// ---------------------------------------------------------------------------

export function useRawStock(params: RawStockQuery | null) {
  return useQuery({
    queryKey: rawMaterialKeys.stock(params ?? { warehouseId: '' }),
    queryFn: () => rawMaterialsService.getStock(params!),
    enabled: !!params?.warehouseId,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

export function useRawLots(params: RawLotsQuery | null, enabled = true) {
  return useQuery({
    queryKey: rawMaterialKeys.lots(params ?? { warehouseId: '' }),
    queryFn: () => rawMaterialsService.getLots(params!),
    enabled: enabled && !!params?.warehouseId,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
  });
}

export function useRawKardex(params: RawKardexQuery | null) {
  return useQuery({
    queryKey: rawMaterialKeys.kardex(params ?? { warehouseId: '', rawMaterialId: '' }),
    queryFn: () => rawMaterialsService.getKardex(params!),
    enabled: !!params?.warehouseId && !!params?.rawMaterialId,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

/** Retener, liberar o corregir un lote: cambia lo que muestran existencias y lotes. */
function useLotMutation<TVars>(fn: (vars: TVars) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

export function useBlockRawLot() {
  return useLotMutation(({ id, reason }: { id: string; reason: string }) =>
    rawMaterialsService.blockLot(id, reason),
  );
}

export function useUnblockRawLot() {
  return useLotMutation((id: string) => rawMaterialsService.unblockLot(id));
}

export function useUpdateRawLot() {
  return useLotMutation(({ id, dto }: { id: string; dto: RawLotUpdate }) =>
    rawMaterialsService.updateLot(id, dto),
  );
}

export function useDownloadRawStock() {
  return useMutation({
    mutationFn: (warehouseId: string) => rawMaterialsService.downloadStock(warehouseId),
  });
}

// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------

export function useRawMovements(params: RawMovementsQuery | null) {
  return useQuery({
    queryKey: rawMaterialKeys.movements(params ?? { warehouseId: '' }),
    queryFn: () => rawMaterialsService.getMovements(params!),
    enabled: !!params?.warehouseId,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

export function useRawMovement(id: string | null) {
  return useQuery({
    queryKey: rawMaterialKeys.movement(id ?? ''),
    queryFn: () => rawMaterialsService.getMovement(id!),
    enabled: !!id,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
  });
}

export function useCreateRawMovement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: RawMovementInput) => rawMaterialsService.createMovement(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
      // Una clave con movimientos ya no deja cambiar su unidad.
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.items() });
    },
  });
}

export function useCancelRawMovement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      rawMaterialsService.cancelMovement(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

// ---------------------------------------------------------------------------
// Traspasos
// ---------------------------------------------------------------------------

export function useRawTransfers(params: RawTransfersQuery, enabled = true) {
  return useQuery({
    queryKey: rawMaterialKeys.transfers(params),
    queryFn: () => rawMaterialsService.getTransfers(params),
    enabled,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

export function useRawTransfer(id: string | null) {
  return useQuery({
    queryKey: rawMaterialKeys.transfer(id ?? ''),
    queryFn: () => rawMaterialsService.getTransfer(id!),
    enabled: !!id,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
  });
}

export function useCreateRawTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: RawTransferInput) => rawMaterialsService.createTransfer(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

export function useReceiveRawTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: RawTransferReceiveInput }) =>
      rawMaterialsService.receiveTransfer(id, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

export function useCancelRawTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      rawMaterialsService.cancelTransfer(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

// ---------------------------------------------------------------------------
// Inventario físico
// ---------------------------------------------------------------------------

export function useRawCounts(params: RawCountsQuery, enabled = true) {
  return useQuery({
    queryKey: rawMaterialKeys.counts(params),
    queryFn: () => rawMaterialsService.getCounts(params),
    enabled,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
    placeholderData: keepPreviousData,
  });
}

/**
 * Detalle de un inventario. En captura trae la diferencia de cada lote contra
 * la existencia de ESE momento, así que no se guarda en caché: cada vez que se
 * abre se vuelve a pedir.
 */
export function useRawCount(id: string | null) {
  return useQuery({
    queryKey: rawMaterialKeys.count(id ?? ''),
    queryFn: () => rawMaterialsService.getCount(id!),
    enabled: !!id,
    staleTime: 0,
    gcTime: 60 * 1000,
  });
}

export function useCreateRawCount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: RawCountInput) => rawMaterialsService.createCount(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

/** Guardar, quitar o subir renglones: no mueve existencias, solo cambia el inventario. */
function useCountDraftMutation<TVars extends { id: string }, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_result, { id }) => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.count(id) });
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.countLists() });
    },
  });
}

export function useSaveRawCountLines() {
  return useCountDraftMutation(
    ({ id, lines, replace }: { id: string; lines: RawCountLineInput[]; replace?: boolean }) =>
      rawMaterialsService.saveCountLines(id, lines, replace === true),
  );
}

export function useDeleteRawCountLine() {
  return useCountDraftMutation(({ id, lineId }: { id: string; lineId: string }) =>
    rawMaterialsService.deleteCountLine(id, lineId),
  );
}

export function useImportRawCount() {
  return useCountDraftMutation(
    ({ id, file, apply, replace }: { id: string; file: File; apply: boolean; replace: boolean }) =>
      rawMaterialsService.importCount(id, file, { apply, replace }),
  );
}

export function useApplyRawCount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, expectedAdjustments }: { id: string; expectedAdjustments: number }) =>
      rawMaterialsService.applyCount(id, expectedAdjustments),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.items() });
    },
  });
}

export function useCancelRawCount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => rawMaterialsService.cancelCount(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
    },
  });
}

export function useDownloadRawCountTemplate() {
  return useMutation({
    mutationFn: ({ warehouseId, mode }: { warehouseId: string; mode: 'lots' | 'catalog' }) =>
      rawMaterialsService.downloadCountTemplate(warehouseId, mode),
  });
}

// ---------------------------------------------------------------------------
// Producto terminado
// ---------------------------------------------------------------------------

export function useFinishedGoods(warehouseId: string | null) {
  return useQuery({
    queryKey: rawMaterialKeys.finishedGoods(warehouseId ?? ''),
    queryFn: () => rawMaterialsService.getFinishedGoods(warehouseId!),
    enabled: !!warehouseId,
    staleTime: LIST_STALE,
    gcTime: LIST_GC,
  });
}
