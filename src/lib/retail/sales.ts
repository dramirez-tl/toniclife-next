// lib/retail/sales.ts — Cómo se leen en pantalla las ventas por liga del distribuidor.

import type { RetailSaleItem } from '@/types/retail';

/**
 * Los productos de una venta en una línea: «2 × Jimmy Coffee, 24 Shake». La cantidad solo se
 * escribe cuando es más de una pieza; un renglón sin nombre o sin piezas no se lista.
 */
export function saleItemsLine(items: readonly RetailSaleItem[] | null | undefined): string {
  return (items ?? [])
    .map((item) => ({ name: (item.name || '').trim(), quantity: Number(item.quantity) || 0 }))
    .filter((item) => item.name && item.quantity > 0)
    .map((item) => (item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name))
    .join(', ');
}
