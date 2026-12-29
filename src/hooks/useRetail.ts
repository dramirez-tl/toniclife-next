// useRetail.ts — Venta al público por la liga del distribuidor.

import { useQuery } from '@tanstack/react-query';
import { retailService } from '@/services/retail.service';

export const retailKeys = {
  all: ['retail'] as const,
  config: () => [...retailKeys.all, 'config'] as const,
  mySales: (limit?: number) => [...retailKeys.all, 'my-sales', limit ?? null] as const,
};

/**
 * Interruptor del API (`PUBLIC_RETAIL_ENABLED`). Un API anterior no tiene la ruta: el error
 * se trata como «apagada» (sin reintentos) y la tienda sigue exactamente como siempre.
 */
export function useRetailConfig() {
  return useQuery({
    queryKey: retailKeys.config(),
    queryFn: () => retailService.getConfig(),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** «Mis ventas por liga» del distribuidor en sesión. */
export function useMyRetailSales(options: { limit?: number; enabled?: boolean } = {}) {
  const { limit, enabled = true } = options;
  return useQuery({
    queryKey: retailKeys.mySales(limit),
    queryFn: () => retailService.getMySales(limit),
    enabled,
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
  });
}
