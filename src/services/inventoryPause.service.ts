// Pausa de inventario para auditoría (API /inventory/pause, mig 231).
import api from '@/lib/axios';
import type {
  InventoryPauseStatus,
  PauseSaleRow,
  ReleasePreview,
  ReleaseResult,
} from '@/types/inventory-pause';

class InventoryPauseService {
  /** Estado de la pausa de una sucursal (solo lectura). */
  async getStatus(branchId: string): Promise<InventoryPauseStatus> {
    const response = await api.get<InventoryPauseStatus>(`/inventory/pause/${branchId}`);
    return response.data;
  }

  /** Pausar: congela las existencias; la caja sigue vendiendo. */
  async start(branchId: string, note?: string): Promise<InventoryPauseStatus> {
    const response = await api.post<InventoryPauseStatus>(`/inventory/pause/${branchId}`, {
      ...(note?.trim() ? { note: note.trim() } : {}),
    });
    return response.data;
  }

  /** Ventas (y devoluciones) hechas durante la pausa, por aplicar. */
  async getSales(branchId: string): Promise<PauseSaleRow[]> {
    const response = await api.get<PauseSaleRow[]>(`/inventory/pause/${branchId}/sales`);
    return response.data;
  }

  /** Lo que se va a descontar al liberar (solo lectura). */
  async getReleasePreview(branchId: string): Promise<ReleasePreview> {
    const response = await api.get<ReleasePreview>(`/inventory/pause/${branchId}/release-preview`);
    return response.data;
  }

  /** Liberar: aplica lo vendido durante la pausa. Todo o nada. */
  async release(branchId: string): Promise<ReleaseResult> {
    const response = await api.post<ReleaseResult>(`/inventory/pause/${branchId}/release`);
    return response.data;
  }
}

export const inventoryPauseService = new InventoryPauseService();
