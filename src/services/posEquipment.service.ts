// posEquipment.service.ts - Equipos del POS (Admin › Sistemas › Equipos del POS): las cajas
// activas con el reporte de su computadora (hardware, periféricos y rendimiento). Solo lectura.

import api from '@/lib/axios';
import type { PosEquipmentRow } from '@/lib/pos-equipment';

class PosEquipmentService {
  async getAll(): Promise<PosEquipmentRow[]> {
    const response = await api.get<PosEquipmentRow[]>('/pos-licenses/equipment');
    return response.data;
  }
}

export const posEquipmentService = new PosEquipmentService();
