// inventory.service.ts - Service for Inventory API
// Ref: TONIC_LIFE_2.0_MASTER.md - Sección 5.2 Módulo Productos e Inventario

import api from '@/lib/api';
import { saveBlob } from '@/lib/download';
import { DEFAULT_TIMEZONE, getTimezoneShortLabel, resolveTimeZone } from '@/lib/timezone-utils';
import {
  MovementStatus,
  AdjustmentStatus,
  AdjustmentType,
  CountType,
  MovementType,
  LotStatus,
  ApplyTransferPayload,
  ResolveTransferDiscrepanciesPayload,
  SetProductBranchBlockDto,
  ProductBranchBlockDto,
} from '@/types/inventory';
import type {
  BranchStockResponseDto,
  BranchStockQueryDto,
  ProductStockDto,
  MovementProductDto,
  MovementScope,
  KardexResponseDto,
  KardexQueryDto,
  PromoDeliveriesQueryDto,
  PromoDeliveriesResponseDto,
  TransferDto,
  TransferListResponseDto,
  TransferQueryDto,
  CreateTransferDto,
  ApproveTransferDto,
  CancelTransferDto,
  RejectTransferDto,
  AdjustmentDto,
  AdjustmentListResponseDto,
  AdjustmentQueryDto,
  CreateAdjustmentDto,
  UpdateAdjustmentDto,
  SubmitAdjustmentDto,
  ApproveAdjustmentDto,
  RejectAdjustmentDto,
  ApplyAdjustmentDto,
  UpdateStockSettingsDto,
  MovementDto,
  MovementListResponseDto,
  MovementQueryDto,
  CreateMovementDto,
  ProductLotDto,
  InventoryStats,
  BranchStockStats,
  ConsolidatedStockResponseDto,
  ConsolidatedStockStats,
  BranchCatalogCoverageResponse,
  BranchCatalogEnableResult,
  EnableBranchCatalogDto,
} from '@/types/inventory';

/** Triggers a browser download for a CSV blob. */
function downloadCsv(data: BlobPart, filename: string): void {
  const blob = new Blob([data], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

class InventoryService {
  // ================================
  // STOCK METHODS
  // ================================

  async getBranchStock(
    branchId: string,
    query: BranchStockQueryDto = {}
  ): Promise<BranchStockResponseDto> {
    const params = new URLSearchParams();

    if (query.search) params.append('search', query.search);
    if (query.code) params.append('code', query.code);
    if (query.categoryId) params.append('categoryId', query.categoryId);
    if (query.lowStock !== undefined) params.append('lowStock', String(query.lowStock));
    if (query.outOfStock !== undefined) params.append('outOfStock', String(query.outOfStock));
    if (query.forMovement) params.append('forMovement', query.forMovement);
    if (query.page) params.append('page', String(query.page));
    if (query.limit) params.append('limit', String(query.limit));
    if (query.sortBy) params.append('sortBy', query.sortBy);
    if (query.sortOrder) params.append('sortOrder', query.sortOrder);

    const response = await api.get<BranchStockResponseDto>(
      `/inventory/branches/${branchId}?${params.toString()}`
    );
    return response.data;
  }

  /**
   * Busca UNA clave para capturarla en un movimiento de la sucursal. Una clave de otro país
   * responde 400 PRODUCT_NOT_IN_BRANCH_COUNTRY con el motivo (lib/inventory/foreign-product),
   * salvo en salidas mientras la sucursal tenga piezas de ella.
   */
  async getMovementProduct(
    branchId: string,
    code: string,
    forMovement: MovementScope,
  ): Promise<MovementProductDto> {
    const response = await api.get<MovementProductDto>(
      `/inventory/branches/${branchId}/movement-product`,
      { params: { code, forMovement } },
    );
    return response.data;
  }

  /**
   * Trae TODO el stock de una sucursal (todas las páginas), para iniciar un
   * conteo físico completo. Pagina en bloques hasta reunir todos los productos.
   */
  async getAllBranchStock(
    branchId: string,
    forMovement?: MovementScope,
  ): Promise<ProductStockDto[]> {
    const pageSize = 100;
    const rows: ProductStockDto[] = [];
    let page = 1;
    let total = 0;
    do {
      const res = await this.getBranchStock(branchId, {
        page,
        limit: pageSize,
        sortBy: 'productName',
        sortOrder: 'asc',
        forMovement,
      });
      total = res.total;
      if (!res.data.length) break;
      rows.push(...res.data);
      page += 1;
    } while (rows.length < total && page <= 1000);
    return rows;
  }

  async getProductStock(productId: string): Promise<ProductStockDto[]> {
    const response = await api.get<ProductStockDto[]>(
      `/inventory/products/${productId}/stock`
    );
    return response.data;
  }

  /** Apagar / encender la venta de un producto en una sucursal (kits que se arman; mig 184). */
  async setProductBranchBlock(
    branchId: string,
    productId: string,
    dto: SetProductBranchBlockDto,
  ): Promise<ProductBranchBlockDto> {
    const response = await api.patch<ProductBranchBlockDto>(
      `/inventory/stock/${branchId}/${productId}/block`,
      dto,
    );
    return response.data;
  }

  async updateStockSettings(
    branchId: string,
    productId: string,
    dto: UpdateStockSettingsDto,
  ): Promise<ProductStockDto> {
    const response = await api.patch<ProductStockDto>(
      `/inventory/stock/${branchId}/${productId}/settings`,
      dto,
    );
    return response.data;
  }

  // ================================
  // CATÁLOGO POS POR SUCURSAL
  // ================================

  /** Cobertura del catálogo POS por sucursal activa con POS (el API la cachea 60 s). */
  async getBranchCatalogCoverage(): Promise<BranchCatalogCoverageResponse> {
    const response = await api.get<BranchCatalogCoverageResponse>('/inventory/branches/catalog-coverage');
    return response.data;
  }

  /**
   * Habilita el catálogo POS de una sucursal (crea filas de stock_levels en 0).
   * Con `dryRun` distinto de `false` es solo vista previa: no escribe nada.
   */
  async enableBranchCatalog(branchId: string, dto: EnableBranchCatalogDto): Promise<BranchCatalogEnableResult> {
    const response = await api.post<BranchCatalogEnableResult>(`/inventory/branches/${branchId}/catalog/enable`, dto);
    return response.data;
  }

  // ================================
  // LOTS METHODS
  // ================================

  async getLots(
    productId: string,
    branchId: string,
    status: LotStatus = LotStatus.AVAILABLE,
  ): Promise<ProductLotDto[]> {
    const params = new URLSearchParams({
      productId,
      branchId,
      status,
    });
    const response = await api.get<ProductLotDto[]>(`/inventory/lots?${params.toString()}`);
    return response.data;
  }

  // ================================
  // KARDEX METHODS
  // ================================

  async getKardex(productId: string, query: KardexQueryDto = {}): Promise<KardexResponseDto> {
    const params = new URLSearchParams();

    if (query.branchId) params.append('branchId', query.branchId);
    if (query.movementType) params.append('movementType', query.movementType);
    if (query.movementCategory) params.append('movementCategory', query.movementCategory);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    if (query.page) params.append('page', String(query.page));
    if (query.limit) params.append('limit', String(query.limit));

    const response = await api.get<KardexResponseDto>(
      `/inventory/kardex/${productId}?${params.toString()}`
    );
    return response.data;
  }

  /**
   * Entregas de una clave de promoción y qué producto se descontó en cada una.
   * Solo consulta: no genera movimientos.
   */
  async getPromoDeliveries(
    productId: string,
    query: PromoDeliveriesQueryDto = {},
  ): Promise<PromoDeliveriesResponseDto> {
    const params = new URLSearchParams();

    if (query.branchId) params.append('branchId', query.branchId);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    if (query.page) params.append('page', String(query.page));
    if (query.limit) params.append('limit', String(query.limit));

    const response = await api.get<PromoDeliveriesResponseDto>(
      `/inventory/kardex/${productId}/promo-deliveries?${params.toString()}`
    );
    return response.data;
  }

  // ================================
  // TRANSFER METHODS
  // ================================

  async createTransfer(data: CreateTransferDto): Promise<TransferDto> {
    const response = await api.post<TransferDto>('/inventory/transfers', data);
    return response.data;
  }

  async getTransfers(query: TransferQueryDto = {}): Promise<TransferListResponseDto> {
    const params = new URLSearchParams();

    if (query.sourceBranchId) params.append('sourceBranchId', query.sourceBranchId);
    if (query.destinationBranchId) params.append('destinationBranchId', query.destinationBranchId);
    if (query.status) params.append('status', query.status);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    if (query.search) params.append('search', query.search);
    if (query.page) params.append('page', String(query.page));
    if (query.limit) params.append('limit', String(query.limit));

    const response = await api.get<TransferListResponseDto>(
      `/inventory/transfers?${params.toString()}`
    );
    return response.data;
  }

  async getTransfer(id: string): Promise<TransferDto> {
    const response = await api.get<TransferDto>(`/inventory/transfers/${id}`);
    return response.data;
  }

  async approveTransfer(id: string, data: ApproveTransferDto = {}): Promise<TransferDto> {
    const response = await api.patch<TransferDto>(
      `/inventory/transfers/${id}/approve`,
      data
    );
    return response.data;
  }

  async cancelTransfer(id: string, data: CancelTransferDto): Promise<TransferDto> {
    const response = await api.patch<TransferDto>(
      `/inventory/transfers/${id}/cancel`,
      data
    );
    return response.data;
  }

  // ================================
  // ADJUSTMENT METHODS
  // ================================

  async createAdjustment(data: CreateAdjustmentDto): Promise<AdjustmentDto> {
    const response = await api.post<AdjustmentDto>('/inventory/counts', data);
    return response.data;
  }

  async getAdjustments(query: AdjustmentQueryDto = {}): Promise<AdjustmentListResponseDto> {
    const params = new URLSearchParams();

    if (query.branchId) params.append('branchId', query.branchId);
    if (query.status) params.append('status', query.status);
    if (query.countType) params.append('countType', query.countType);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    if (query.search) params.append('search', query.search);
    if (query.page) params.append('page', String(query.page));
    if (query.limit) params.append('limit', String(query.limit));

    const response = await api.get<AdjustmentListResponseDto>(
      `/inventory/counts?${params.toString()}`
    );
    return response.data;
  }

  async getAdjustment(id: string): Promise<AdjustmentDto> {
    const response = await api.get<AdjustmentDto>(`/inventory/counts/${id}`);
    return response.data;
  }

  async getBranchPosLock(branchId: string): Promise<{ locked: boolean; message: string | null }> {
    const response = await api.get<{ locked: boolean; message: string | null }>(
      `/inventory/counts/branch-lock/${branchId}`,
    );
    return response.data;
  }

  async lockBranchPos(branchId: string): Promise<{ locked: boolean; message: string | null }> {
    const response = await api.post<{ locked: boolean; message: string | null }>(
      `/inventory/counts/branch-lock/${branchId}`,
    );
    return response.data;
  }

  async unlockBranchPos(branchId: string): Promise<{ locked: boolean; message: string | null }> {
    const response = await api.delete<{ locked: boolean; message: string | null }>(
      `/inventory/counts/branch-lock/${branchId}`,
    );
    return response.data;
  }

  async forceUnlockBranchPos(
    branchId: string,
  ): Promise<{ locked: boolean; message: string | null; cancelledCounts: number }> {
    const response = await api.post<{
      locked: boolean;
      message: string | null;
      cancelledCounts: number;
    }>(`/inventory/counts/branch-lock/${branchId}/force-unlock`);
    return response.data;
  }

  async updateAdjustment(id: string, data: UpdateAdjustmentDto): Promise<AdjustmentDto> {
    const response = await api.patch<AdjustmentDto>(`/inventory/counts/${id}`, data);
    return response.data;
  }

  async submitAdjustment(id: string, data: SubmitAdjustmentDto = {}): Promise<AdjustmentDto> {
    const response = await api.patch<AdjustmentDto>(
      `/inventory/counts/${id}/submit`,
      data
    );
    return response.data;
  }

  async approveAdjustment(id: string, data: ApproveAdjustmentDto = {}): Promise<AdjustmentDto> {
    const response = await api.patch<AdjustmentDto>(
      `/inventory/counts/${id}/approve`,
      data
    );
    return response.data;
  }

  async rejectAdjustment(id: string, data: RejectAdjustmentDto): Promise<AdjustmentDto> {
    const response = await api.patch<AdjustmentDto>(
      `/inventory/counts/${id}/reject`,
      data
    );
    return response.data;
  }

  async applyAdjustment(id: string, data: ApplyAdjustmentDto = {}): Promise<AdjustmentDto> {
    const response = await api.post<AdjustmentDto>(
      `/inventory/counts/${id}/apply`,
      data
    );
    return response.data;
  }

  async cancelAdjustment(id: string): Promise<void> {
    await api.delete(`/inventory/counts/${id}`);
  }

  // ================================
  // INVENTORY SUMMARY
  // ================================

  async getInventorySummary(): Promise<any> {
    const response = await api.get('/inventory');
    return response.data;
  }

  // ================================
  // STATS & EXPORT
  // ================================

  async getBranchStockStats(
    branchId: string,
    query: BranchStockQueryDto = {},
  ): Promise<BranchStockStats> {
    const params = new URLSearchParams();
    if (query.search) params.append('search', query.search);
    if (query.code) params.append('code', query.code);
    if (query.categoryId) params.append('categoryId', query.categoryId);
    const response = await api.get<BranchStockStats>(
      `/inventory/branches/${branchId}/stats?${params.toString()}`,
    );
    return response.data;
  }

  async exportBranchStock(
    branchId: string,
    query: BranchStockQueryDto = {},
    filename = `inventario-${new Date().toISOString().slice(0, 10)}.csv`,
  ): Promise<void> {
    const params = new URLSearchParams();
    if (query.search) params.append('search', query.search);
    if (query.code) params.append('code', query.code);
    if (query.categoryId) params.append('categoryId', query.categoryId);
    if (query.lowStock !== undefined) params.append('lowStock', String(query.lowStock));
    if (query.outOfStock !== undefined) params.append('outOfStock', String(query.outOfStock));
    const response = await api.get(
      `/inventory/branches/${branchId}/export?${params.toString()}`,
      { responseType: 'blob' },
    );
    downloadCsv(response.data, filename);
  }

  // ================================
  // TODAS LAS SUCURSALES (existencias sumadas por producto)
  // ================================

  /** Un renglón por producto con lo que hay en todas las sucursales. */
  async getConsolidatedStock(
    query: BranchStockQueryDto = {},
  ): Promise<ConsolidatedStockResponseDto> {
    const params = new URLSearchParams();
    if (query.search) params.append('search', query.search);
    if (query.code) params.append('code', query.code);
    if (query.categoryId) params.append('categoryId', query.categoryId);
    if (query.lowStock !== undefined) params.append('lowStock', String(query.lowStock));
    if (query.outOfStock !== undefined) params.append('outOfStock', String(query.outOfStock));
    if (query.page) params.append('page', String(query.page));
    if (query.limit) params.append('limit', String(query.limit));
    if (query.sortBy) params.append('sortBy', query.sortBy);
    if (query.sortOrder) params.append('sortOrder', query.sortOrder);
    const response = await api.get<ConsolidatedStockResponseDto>(
      `/inventory/consolidated?${params.toString()}`,
    );
    return response.data;
  }

  async getConsolidatedStockStats(
    query: BranchStockQueryDto = {},
  ): Promise<ConsolidatedStockStats> {
    const params = new URLSearchParams();
    if (query.search) params.append('search', query.search);
    if (query.code) params.append('code', query.code);
    if (query.categoryId) params.append('categoryId', query.categoryId);
    const response = await api.get<ConsolidatedStockStats>(
      `/inventory/consolidated/stats?${params.toString()}`,
    );
    return response.data;
  }

  /** CSV: totales por producto + una columna por sucursal. */
  async exportConsolidatedStock(
    query: BranchStockQueryDto = {},
    filename = 'inventario_todas_las_sucursales.csv',
  ): Promise<void> {
    const params = new URLSearchParams();
    if (query.search) params.append('search', query.search);
    if (query.code) params.append('code', query.code);
    if (query.categoryId) params.append('categoryId', query.categoryId);
    if (query.lowStock !== undefined) params.append('lowStock', String(query.lowStock));
    if (query.outOfStock !== undefined) params.append('outOfStock', String(query.outOfStock));
    const response = await api.get(
      `/inventory/consolidated/export?${params.toString()}`,
      { responseType: 'blob' },
    );
    downloadCsv(response.data, filename);
  }

  /**
   * Excel de UN producto sucursal por sucursal (la ventana del desglose).
   * Backend: GET /inventory/products/:id/stock/xlsx. El nombre se arma aquí:
   * Content-Disposition no se expone por CORS.
   */
  async downloadProductBranchesXlsx(productId: string, filename: string): Promise<void> {
    const response = await api.get(`/inventory/products/${productId}/stock/xlsx`, {
      responseType: 'blob',
    });
    saveBlob(
      response.data as BlobPart,
      filename,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }

  async getMovementStats(query: MovementQueryDto = {}): Promise<InventoryStats> {
    const params = new URLSearchParams();
    if (query.branchId) params.append('branchId', query.branchId);
    if (query.movementType) params.append('movementType', query.movementType);
    if (query.movementCategory) params.append('movementCategory', query.movementCategory);
    if (query.excludeCategory) params.append('excludeCategory', query.excludeCategory);
    if (query.search) params.append('search', query.search);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    const response = await api.get<InventoryStats>(
      `/inventory/movements/stats?${params.toString()}`,
    );
    return response.data;
  }

  async exportMovements(
    query: MovementQueryDto = {},
    filename?: string,
  ): Promise<void> {
    const params = new URLSearchParams();
    if (query.branchId) params.append('branchId', query.branchId);
    if (query.movementType) params.append('movementType', query.movementType);
    if (query.movementCategory) params.append('movementCategory', query.movementCategory);
    if (query.excludeCategory) params.append('excludeCategory', query.excludeCategory);
    if (query.status) params.append('status', query.status);
    if (query.search) params.append('search', query.search);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    const response = await api.get(
      `/inventory/movements/export?${params.toString()}`,
      { responseType: 'blob' },
    );
    const kind = query.movementType === MovementType.EXIT ? 'salidas' : 'entradas';
    downloadCsv(
      response.data,
      filename || `${kind}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  }

  async getTransferStats(query: TransferQueryDto = {}): Promise<InventoryStats> {
    const params = new URLSearchParams();
    if (query.sourceBranchId) params.append('sourceBranchId', query.sourceBranchId);
    if (query.destinationBranchId) params.append('destinationBranchId', query.destinationBranchId);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    if (query.search) params.append('search', query.search);
    const response = await api.get<InventoryStats>(
      `/inventory/transfers/stats?${params.toString()}`,
    );
    return response.data;
  }

  async exportTransfers(query: TransferQueryDto = {}): Promise<void> {
    const params = new URLSearchParams();
    if (query.sourceBranchId) params.append('sourceBranchId', query.sourceBranchId);
    if (query.destinationBranchId) params.append('destinationBranchId', query.destinationBranchId);
    if (query.status) params.append('status', query.status);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    if (query.search) params.append('search', query.search);
    const response = await api.get(
      `/inventory/transfers/export?${params.toString()}`,
      { responseType: 'blob' },
    );
    downloadCsv(response.data, `traspasos-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  async getAdjustmentStats(query: AdjustmentQueryDto = {}): Promise<InventoryStats> {
    const params = new URLSearchParams();
    if (query.branchId) params.append('branchId', query.branchId);
    if (query.countType) params.append('countType', query.countType);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    const response = await api.get<InventoryStats>(
      `/inventory/counts/stats?${params.toString()}`,
    );
    return response.data;
  }

  async exportAdjustments(query: AdjustmentQueryDto = {}): Promise<void> {
    const params = new URLSearchParams();
    if (query.branchId) params.append('branchId', query.branchId);
    if (query.status) params.append('status', query.status);
    if (query.countType) params.append('countType', query.countType);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    const response = await api.get(
      `/inventory/counts/export?${params.toString()}`,
      { responseType: 'blob' },
    );
    downloadCsv(response.data, `ajustes-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  // ================================
  // TRANSFER ADDITIONAL METHODS
  // ================================

  async rejectTransfer(id: string, dto: { reason: string }): Promise<TransferDto> {
    const response = await api.patch<TransferDto>(
      `/inventory/transfers/${id}/reject`,
      dto
    );
    return response.data;
  }

  async applyTransfer(
    id: string,
    payload?: ApplyTransferPayload,
  ): Promise<TransferDto> {
    const response = await api.post<TransferDto>(
      `/inventory/transfers/${id}/apply`,
      payload ?? {},
    );
    return response.data;
  }

  /**
   * Aclara diferencias de un traspaso ya recibido: lo que llegó después entra
   * al destino, lo devuelto regresa al origen y lo extraviado se da de baja.
   */
  async resolveTransferDiscrepancies(
    id: string,
    payload: ResolveTransferDiscrepanciesPayload,
  ): Promise<TransferDto> {
    const response = await api.post<TransferDto>(
      `/inventory/transfers/${id}/discrepancies/resolve`,
      payload,
    );
    return response.data;
  }

  // ================================
  // MOVEMENT METHODS (Entradas/Salidas)
  // ================================

  async createMovement(data: CreateMovementDto): Promise<MovementDto> {
    const response = await api.post<MovementDto>('/inventory/movements', data);
    return response.data;
  }

  async getMovements(query: MovementQueryDto = {}): Promise<MovementListResponseDto> {
    const params = new URLSearchParams();

    if (query.branchId) params.append('branchId', query.branchId);
    if (query.movementType) params.append('movementType', query.movementType);
    if (query.movementCategory) params.append('movementCategory', query.movementCategory);
    if (query.excludeCategory) params.append('excludeCategory', query.excludeCategory);
    if (query.status) params.append('status', query.status);
    if (query.search) params.append('search', query.search);
    if (query.fromDate) params.append('fromDate', query.fromDate);
    if (query.toDate) params.append('toDate', query.toDate);
    if (query.page) params.append('page', String(query.page));
    if (query.limit) params.append('limit', String(query.limit));

    const response = await api.get<MovementListResponseDto>(
      `/inventory/movements?${params.toString()}`
    );
    return response.data;
  }

  async getMovement(id: string): Promise<MovementDto> {
    const response = await api.get<MovementDto>(`/inventory/movements/${id}`);
    return response.data;
  }

  async approveMovement(id: string, notes?: string): Promise<MovementDto> {
    const response = await api.patch<MovementDto>(
      `/inventory/movements/${id}/approve`,
      notes ? { notes } : {}
    );
    return response.data;
  }

  async rejectMovement(id: string, reason: string): Promise<MovementDto> {
    const response = await api.patch<MovementDto>(
      `/inventory/movements/${id}/reject`,
      { reason }
    );
    return response.data;
  }

  getMovementReasonLabel(reason: string): string {
    const labels: Record<string, string> = {
      purchase: 'Compra a proveedor',
      return_from_customer: 'Devolución de cliente',
      transfer_in: 'Recepción de traspaso',
      initial_stock: 'Stock inicial',
      production: 'Producción',
      found: 'Producto encontrado',
      sale: 'Venta',
      return_to_supplier: 'Devolución a proveedor',
      transfer_out: 'Envío de traspaso',
      loss: 'Pérdida',
      expiration: 'Caducidad',
      damage: 'Daño/Merma',
      adjustment: 'Ajuste',
      other: 'Otros',
    };
    return labels[reason] || reason;
  }

  // ================================
  // UTILITIES
  // ================================

  formatCurrency(amount: number | string): string {
    const value = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
    }).format(value);
  }

  getTransferStatusLabel(status: MovementStatus | string): string {
    const labels: Record<string, string> = {
      [MovementStatus.DRAFT]: 'Borrador',
      [MovementStatus.PENDING]: 'Pendiente',
      [MovementStatus.APPROVED]: 'En Tránsito',
      [MovementStatus.APPLIED]: 'Aplicado',
      [MovementStatus.REJECTED]: 'Rechazado',
      [MovementStatus.CANCELLED]: 'Cancelado',
    };
    return labels[status] || status;
  }

  getTransferStatusColor(status: MovementStatus | string): string {
    const colors: Record<string, string> = {
      [MovementStatus.DRAFT]: 'default',
      [MovementStatus.PENDING]: 'warning',
      [MovementStatus.APPROVED]: 'info',
      [MovementStatus.APPLIED]: 'success',
      [MovementStatus.REJECTED]: 'error',
      [MovementStatus.CANCELLED]: 'error',
    };
    return colors[status] || 'default';
  }

  getAdjustmentStatusLabel(status: AdjustmentStatus | string): string {
    // Incluye estados de ajustes (legacy) y de conteos de inventario v2.0.
    const labels: Record<string, string> = {
      draft: 'Borrador',
      planned: 'Planificado',
      in_progress: 'En Progreso',
      pending_approval: 'Pendiente de Aprobación',
      pending_review: 'Pendiente de Revisión',
      completed: 'Completado',
      reviewed: 'Revisado',
      approved: 'Aprobado',
      applied: 'Aplicado',
      rejected: 'Rechazado',
      cancelled: 'Cancelado',
    };
    return labels[status] || status;
  }

  getAdjustmentStatusColor(status: AdjustmentStatus | string): string {
    const colors: Record<string, string> = {
      draft: 'default',
      planned: 'default',
      in_progress: 'info',
      pending_approval: 'warning',
      pending_review: 'warning',
      completed: 'info',
      reviewed: 'info',
      approved: 'info',
      applied: 'success',
      rejected: 'error',
      cancelled: 'error',
    };
    return colors[status] || 'default';
  }

  getAdjustmentTypeLabel(type: AdjustmentType): string {
    const labels: Record<AdjustmentType, string> = {
      [AdjustmentType.COUNT]: 'Conteo Físico',
      [AdjustmentType.CORRECTION]: 'Corrección',
      [AdjustmentType.DAMAGE]: 'Daño/Merma',
      [AdjustmentType.EXPIRATION]: 'Caducidad',
      [AdjustmentType.LOSS]: 'Pérdida',
      [AdjustmentType.FOUND]: 'Encontrado',
    };
    return labels[type] || type;
  }

  getCountTypeLabel(type: CountType): string {
    const labels: Record<CountType, string> = {
      [CountType.FULL]: 'Completo',
      [CountType.PARTIAL]: 'Parcial',
      [CountType.SPOT_CHECK]: 'Punto de control',
      [CountType.CYCLE]: 'Cíclico',
    };
    return labels[type] || type;
  }

  getMovementTypeLabel(type: MovementType): string {
    const labels: Record<MovementType, string> = {
      [MovementType.ENTRY]: 'Entrada',
      [MovementType.EXIT]: 'Salida',
      [MovementType.TRANSFER_OUT]: 'Traspaso (salida)',
      [MovementType.TRANSFER_IN]: 'Traspaso (entrada)',
      [MovementType.ADJUSTMENT_POSITIVE]: 'Ajuste (+)',
      [MovementType.ADJUSTMENT_NEGATIVE]: 'Ajuste (−)',
      [MovementType.INITIAL_LOAD]: 'Carga inicial',
      [MovementType.PHYSICAL_COUNT]: 'Conteo físico',
      // Alias de creación (no llegan del API como tipo guardado)
      [MovementType.TRANSFER]: 'Traspaso',
      [MovementType.ADJUSTMENT]: 'Ajuste',
      [MovementType.RETURN]: 'Devolución',
      [MovementType.PRODUCTION]: 'Producción',
      [MovementType.LOSS]: 'Pérdida',
    };
    return labels[type] || type;
  }

  formatDate(date: string | undefined): string {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  formatDateTime(date: string | undefined, timezone: string = DEFAULT_TIMEZONE): string {
    if (!date) return '-';
    return new Date(date).toLocaleString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: resolveTimeZone(timezone),
    });
  }

  /** Returns "HH:mm · MX Noroeste" label for a given timezone. */
  tzLabel(timezone: string = DEFAULT_TIMEZONE): string {
    return getTimezoneShortLabel(timezone);
  }
}

export const inventoryService = new InventoryService();
export default inventoryService;
