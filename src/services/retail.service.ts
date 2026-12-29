// retail.service.ts — Venta al público por la liga del distribuidor (API `retail/`).

import api from '@/lib/axios';
import type { RetailConfig, RetailMySales } from '@/types/retail';

class RetailService {
  /** ¿Está encendida la venta al público (y la compra sin cuenta) en este ambiente? */
  async getConfig(): Promise<RetailConfig> {
    const response = await api.get<RetailConfig>('/retail/config');
    return response.data;
  }

  /** Ventas que el público le ha hecho al distribuidor en sesión, y el resumen de su periodo. */
  async getMySales(limit?: number): Promise<RetailMySales> {
    const response = await api.get<RetailMySales>('/retail/my-sales', limit ? { params: { limit } } : undefined);
    return response.data;
  }
}

export const retailService = new RetailService();
