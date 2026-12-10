// Materia prima y producción (API /raw-materials, mig 234).
import api from '@/lib/axios';
import { filenameFromDisposition, saveBlob, withReadableBlobError } from '@/lib/download';
import type {
  FinishedGoodsView,
  FinishedProductLookup,
  Paged,
  RawCountDetail,
  RawCountImportResult,
  RawCountInput,
  RawCountLineInput,
  RawCountListRow,
  RawCountsQuery,
  RawKardexQuery,
  RawKardexRow,
  RawLot,
  RawLotSuggestion,
  RawLotUpdate,
  RawLotsQuery,
  RawLotsResponse,
  RawMaterialInput,
  RawMaterialItem,
  RawMaterialLookup,
  RawMaterialUpdate,
  RawMaterialsListQuery,
  RawMovementDetail,
  RawMovementInput,
  RawMovementListRow,
  RawMovementsQuery,
  RawStockQuery,
  RawStockResponse,
  RawSupplier,
  RawSupplierInput,
  RawSuppliersQuery,
  RawTransferDetail,
  RawTransferInput,
  RawTransferReceiveInput,
  RawTransfersQuery,
  RawTransfersResponse,
  RawWarehousesResponse,
} from '@/types/raw-materials';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const BASE = '/raw-materials';

class RawMaterialsService {
  // ---- Almacenes y catálogos ----------------------------------------------

  async getWarehouses(): Promise<RawWarehousesResponse> {
    const response = await api.get<RawWarehousesResponse>(`${BASE}/warehouses`);
    return response.data;
  }

  async getItems(params: RawMaterialsListQuery = {}): Promise<Paged<RawMaterialItem> & { unitPending: number }> {
    const response = await api.get<Paged<RawMaterialItem> & { unitPending: number }>(`${BASE}/items`, { params });
    return response.data;
  }

  /** Buscador de insumos activos (hasta 30) para capturar partidas. */
  async lookupItems(search: string): Promise<RawMaterialLookup[]> {
    const term = search.trim();
    const response = await api.get<RawMaterialLookup[]>(`${BASE}/items/lookup`, {
      params: term ? { search: term } : {},
    });
    return response.data;
  }

  async getItem(id: string): Promise<RawMaterialItem> {
    const response = await api.get<RawMaterialItem>(`${BASE}/items/${id}`);
    return response.data;
  }

  async createItem(dto: RawMaterialInput): Promise<RawMaterialItem> {
    const response = await api.post<RawMaterialItem>(`${BASE}/items`, dto);
    return response.data;
  }

  async updateItem(id: string, dto: RawMaterialUpdate): Promise<RawMaterialItem> {
    const response = await api.patch<RawMaterialItem>(`${BASE}/items/${id}`, dto);
    return response.data;
  }

  async getSuppliers(params: RawSuppliersQuery = {}): Promise<Paged<RawSupplier>> {
    const response = await api.get<Paged<RawSupplier>>(`${BASE}/suppliers`, { params });
    return response.data;
  }

  async createSupplier(dto: RawSupplierInput): Promise<RawSupplier> {
    const response = await api.post<RawSupplier>(`${BASE}/suppliers`, dto);
    return response.data;
  }

  async updateSupplier(id: string, dto: Partial<RawSupplierInput>): Promise<RawSupplier> {
    const response = await api.patch<RawSupplier>(`${BASE}/suppliers/${id}`, dto);
    return response.data;
  }

  /** Productos que se fabrican (salida a producción). El API pide 2 letras o más. */
  async lookupProducts(search: string): Promise<FinishedProductLookup[]> {
    const term = search.trim();
    if (term.length < 2) return [];
    const response = await api.get<FinishedProductLookup[]>(`${BASE}/products/lookup`, {
      params: { search: term },
    });
    return response.data;
  }

  // ---- Existencias, lotes y kardex ----------------------------------------

  async getStock(params: RawStockQuery): Promise<RawStockResponse> {
    const response = await api.get<RawStockResponse>(`${BASE}/stock`, { params });
    return response.data;
  }

  async getLots(params: RawLotsQuery): Promise<RawLotsResponse> {
    const response = await api.get<RawLotsResponse>(`${BASE}/lots`, { params });
    return response.data;
  }

  /** Con qué lotes se surtiría una salida (solo propone; no aparta). */
  async suggestLots(params: {
    warehouseId: string;
    rawMaterialId: string;
    quantity: number;
    toProduction: boolean;
  }): Promise<RawLotSuggestion> {
    const response = await api.get<RawLotSuggestion>(`${BASE}/lots/suggest`, {
      params: {
        warehouseId: params.warehouseId,
        rawMaterialId: params.rawMaterialId,
        quantity: params.quantity,
        toProduction: params.toProduction ? 'true' : 'false',
      },
    });
    return response.data;
  }

  async blockLot(id: string, reason: string): Promise<RawLot> {
    const response = await api.post<RawLot>(`${BASE}/lots/${id}/block`, { reason });
    return response.data;
  }

  async unblockLot(id: string): Promise<RawLot> {
    const response = await api.post<RawLot>(`${BASE}/lots/${id}/unblock`);
    return response.data;
  }

  async updateLot(id: string, dto: RawLotUpdate): Promise<RawLot> {
    const response = await api.patch<RawLot>(`${BASE}/lots/${id}`, dto);
    return response.data;
  }

  async getKardex(params: RawKardexQuery): Promise<Paged<RawKardexRow>> {
    const response = await api.get<Paged<RawKardexRow>>(`${BASE}/kardex`, { params });
    return response.data;
  }

  /** Existencias por lote en Excel. Baja el archivo en el navegador. */
  async downloadStock(warehouseId: string): Promise<void> {
    await this.download(`${BASE}/stock/export`, { warehouseId }, 'existencias-materia-prima.xlsx');
  }

  // ---- Movimientos ---------------------------------------------------------

  async getMovements(params: RawMovementsQuery): Promise<Paged<RawMovementListRow>> {
    const response = await api.get<Paged<RawMovementListRow>>(`${BASE}/movements`, { params });
    return response.data;
  }

  async getMovement(id: string): Promise<RawMovementDetail> {
    const response = await api.get<RawMovementDetail>(`${BASE}/movements/${id}`);
    return response.data;
  }

  async createMovement(dto: RawMovementInput): Promise<RawMovementDetail> {
    const response = await api.post<RawMovementDetail>(`${BASE}/movements`, dto);
    return response.data;
  }

  async cancelMovement(id: string, reason: string): Promise<RawMovementDetail> {
    const response = await api.post<RawMovementDetail>(`${BASE}/movements/${id}/cancel`, { reason });
    return response.data;
  }

  // ---- Traspasos -----------------------------------------------------------

  async getTransfers(params: RawTransfersQuery = {}): Promise<RawTransfersResponse> {
    const response = await api.get<RawTransfersResponse>(`${BASE}/transfers`, { params });
    return response.data;
  }

  async getTransfer(id: string): Promise<RawTransferDetail> {
    const response = await api.get<RawTransferDetail>(`${BASE}/transfers/${id}`);
    return response.data;
  }

  async createTransfer(dto: RawTransferInput): Promise<RawTransferDetail> {
    const response = await api.post<RawTransferDetail>(`${BASE}/transfers`, dto);
    return response.data;
  }

  async receiveTransfer(id: string, dto: RawTransferReceiveInput): Promise<RawTransferDetail> {
    const response = await api.post<RawTransferDetail>(`${BASE}/transfers/${id}/receive`, dto);
    return response.data;
  }

  async cancelTransfer(id: string, reason: string): Promise<RawTransferDetail> {
    const response = await api.post<RawTransferDetail>(`${BASE}/transfers/${id}/cancel`, { reason });
    return response.data;
  }

  // ---- Inventario físico ---------------------------------------------------

  async getCounts(params: RawCountsQuery = {}): Promise<Paged<RawCountListRow>> {
    const response = await api.get<Paged<RawCountListRow>>(`${BASE}/counts`, { params });
    return response.data;
  }

  async getCount(id: string): Promise<RawCountDetail> {
    const response = await api.get<RawCountDetail>(`${BASE}/counts/${id}`);
    return response.data;
  }

  async createCount(dto: RawCountInput): Promise<RawCountDetail> {
    const response = await api.post<RawCountDetail>(`${BASE}/counts`, dto);
    return response.data;
  }

  /** Guarda renglones contados (no mueve existencias). `replace` = sustituye todo lo capturado. */
  async saveCountLines(id: string, lines: RawCountLineInput[], replace = false): Promise<RawCountDetail> {
    const response = await api.put<RawCountDetail>(`${BASE}/counts/${id}/lines`, { lines, replace });
    return response.data;
  }

  async deleteCountLine(id: string, lineId: string): Promise<RawCountDetail> {
    const response = await api.delete<RawCountDetail>(`${BASE}/counts/${id}/lines/${lineId}`);
    return response.data;
  }

  /**
   * Sube la plantilla de Excel. Sin `apply` solo devuelve la revisión; con
   * `apply` guarda los renglones si ninguno tiene problema.
   */
  async importCount(
    id: string,
    file: File,
    options: { apply: boolean; replace: boolean },
  ): Promise<RawCountImportResult> {
    const form = new FormData();
    form.append('file', file);
    form.append('apply', options.apply ? 'true' : 'false');
    form.append('replace', options.replace ? 'true' : 'false');
    const response = await api.post<RawCountImportResult>(`${BASE}/counts/${id}/import`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  }

  /** Aplica el inventario: ajusta existencias. `expectedAdjustments` = los de la vista previa. */
  async applyCount(id: string, expectedAdjustments: number): Promise<RawCountDetail> {
    const response = await api.post<RawCountDetail>(`${BASE}/counts/${id}/apply`, { expectedAdjustments });
    return response.data;
  }

  async cancelCount(id: string): Promise<RawCountDetail> {
    const response = await api.post<RawCountDetail>(`${BASE}/counts/${id}/cancel`);
    return response.data;
  }

  /** Plantilla de Excel para contar. `catalog` = además un renglón por cada clave sin existencia. */
  async downloadCountTemplate(warehouseId: string, mode: 'lots' | 'catalog'): Promise<void> {
    await this.download(`${BASE}/counts/template`, { warehouseId, mode }, 'inventario-fisico-materia-prima.xlsx');
  }

  // ---- Producto terminado ---------------------------------------------------

  async getFinishedGoods(warehouseId: string): Promise<FinishedGoodsView> {
    const response = await api.get<FinishedGoodsView>(`${BASE}/finished-goods`, { params: { warehouseId } });
    return response.data;
  }

  // ---- Descargas -------------------------------------------------------------

  private async download(url: string, params: Record<string, string>, fallbackName: string): Promise<void> {
    try {
      const response = await api.get<Blob>(url, { params, responseType: 'blob' });
      const name = filenameFromDisposition(response.headers['content-disposition']) ?? fallbackName;
      saveBlob(response.data, name, XLSX);
    } catch (err) {
      throw await withReadableBlobError(err);
    }
  }
}

export const rawMaterialsService = new RawMaterialsService();
