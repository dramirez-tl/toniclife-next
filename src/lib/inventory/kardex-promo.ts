// Kardex y promociones (Operaciones, 28-dic-2026). Lógica pura de la pantalla
// Inventario › Kardex:
//  - En el producto que se regala, la salida por una promo se nombra con la
//    clave de la promo («Promoción PROMO154») en vez de «Venta POS».
//  - En la clave PROMO (que no lleva existencia propia) se listan sus entregas
//    y qué producto se descontó en cada una. Es solo consulta.

import type {
  KardexComponentOf,
  PromoDeliveryDeductionDto,
  PromoDeliveryDeductionStatus,
  PromoDeliveryDto,
} from '@/types/inventory';

export const PROMOTIONAL_PRODUCT_TYPE = 'promotional';

/** Claves de las promos por las que salió el renglón (vacío = no fue por promo). */
export function promoCodesOf(componentOf?: KardexComponentOf | null): string[] {
  if (!componentOf) return [];
  const codes = componentOf.products
    .filter((p) => p.productType === PROMOTIONAL_PRODUCT_TYPE)
    .map((p) => p.code);
  return [...new Set(codes)];
}

/** ¿El renglón también cubre algo que no es promo (venta directa o un kit)? */
function sharedWithNonPromo(componentOf: KardexComponentOf): boolean {
  return (
    componentOf.withDirectSale ||
    componentOf.products.some((p) => p.productType !== PROMOTIONAL_PRODUCT_TYPE)
  );
}

/**
 * Texto de la columna «Tipo» cuando el renglón salió (o regresó) por una
 * promo; `null` si no aplica y se usa la etiqueta de siempre.
 *
 * @param baseLabel Etiqueta normal del renglón («Venta POS», «Devolución Venta»).
 */
export function promoMovementLabel(
  baseLabel: string,
  movementCategory: string | undefined,
  componentOf?: KardexComponentOf | null,
): string | null {
  const codes = promoCodesOf(componentOf);
  if (!componentOf || codes.length === 0) return null;
  const promo = `Promoción ${codes.join(' + ')}`;
  if (movementCategory === 'return_from_customer') return `Devolución · ${promo}`;
  return sharedWithNonPromo(componentOf) ? `${baseLabel} + ${promo}` : promo;
}

/** Aclaración para el `title` de la etiqueta. */
export function promoMovementHint(componentOf?: KardexComponentOf | null): string {
  if (!componentOf) return '';
  const names = componentOf.products
    .filter((p) => p.productType === PROMOTIONAL_PRODUCT_TYPE)
    .map((p) => p.name);
  if (names.length === 0) return '';
  const base = `Pieza entregada por la promoción: ${[...new Set(names)].join(' + ')}`;
  return componentOf.exact
    ? base
    : `${base}. Se dedujo por descarte: la promoción cambió de producto después de esta venta.`;
}

// ── Entregas de la clave PROMO ───────────────────────────────────────────────

export const DELIVERY_STATUS_LABELS: Record<PromoDeliveryDeductionStatus, string> = {
  applied: 'Descontado',
  returned: 'Devuelto',
  pending_pause: 'Pendiente',
  none: 'Sin descuento',
  unresolved: 'Sin relacionar',
};

export const DELIVERY_STATUS_HINTS: Record<PromoDeliveryDeductionStatus, string> = {
  applied: 'La caja descontó del inventario el producto que se regala.',
  returned: 'La venta se canceló: las piezas regresaron al inventario.',
  pending_pause:
    'La sucursal está en pausa de inventario: se descuenta cuando Operaciones la libere.',
  none: 'En esta venta la promoción no descontó nada: no tenía un producto asignado para esa sucursal en ese momento, o la venta no movió inventario.',
  unresolved:
    'La venta sí movió inventario, pero no se pudo saber qué pieza corresponde a esta promoción.',
};

export const DELIVERY_STATUS_COLORS: Record<PromoDeliveryDeductionStatus, string> = {
  applied: 'bg-green-100 text-green-700',
  returned: 'bg-purple-100 text-purple-700',
  pending_pause: 'bg-amber-100 text-amber-800',
  none: 'bg-gray-100 text-gray-700',
  unresolved: 'bg-gray-100 text-gray-700',
};

const fmt = (n: number): string =>
  new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(n);

/** «25 → 24» */
export function stockChangeText(d: Pick<PromoDeliveryDeductionDto, 'quantityBefore' | 'quantityAfter'>): string {
  return `${fmt(d.quantityBefore)} → ${fmt(d.quantityAfter)}`;
}

/** «8180 Nerlife 60 Caps ×1 (25 → 24)» */
export function deductionText(d: PromoDeliveryDeductionDto): string {
  return `${d.productCode} ${d.productName} ×${fmt(d.quantity)} (${stockChangeText(d)})`;
}

/** «5 entregas · 5 piezas» (+ «· 1 cancelada»). */
export function deliveriesSummaryText(totals: {
  total: number;
  totalQuantity: number;
  cancelledCount: number;
}): string {
  const parts = [
    `${fmt(totals.total)} ${totals.total === 1 ? 'entrega' : 'entregas'}`,
    `${fmt(totals.totalQuantity)} ${totals.totalQuantity === 1 ? 'pieza' : 'piezas'}`,
  ];
  if (totals.cancelledCount > 0) {
    parts.push(
      `${fmt(totals.cancelledCount)} ${totals.cancelledCount === 1 ? 'cancelada' : 'canceladas'}`,
    );
  }
  return parts.join(' · ');
}

/**
 * Fecha para el nombre de un archivo exportado: AAAA-MM-DD en hora Centro.
 * `toISOString()` da la fecha en UTC y desde las 18:00 hora Centro ya dice «mañana».
 */
export function exportFileDate(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}

export const PROMO_DELIVERIES_CSV_HEADERS = [
  'Folio de venta',
  'Fecha',
  'Sucursal',
  'Piezas de la promo',
  'Estado',
  '# Movimiento',
  'Tipo',
  'Clave descontada',
  'Producto descontado',
  'Cantidad',
  'Existencia anterior',
  'Existencia nueva',
  'Procesado por',
];

type CsvCell = string | number | null | undefined;

/**
 * Un renglón por pieza descontada (o devuelta); una entrega sin descuento
 * sale en un renglón con esas columnas vacías, para que no se pierda.
 */
export function promoDeliveriesCsvRows(
  deliveries: PromoDeliveryDto[],
  formatDate: (delivery: PromoDeliveryDto) => string,
): CsvCell[][] {
  const rows: CsvCell[][] = [];
  for (const delivery of deliveries) {
    const head: CsvCell[] = [
      delivery.saleNumber,
      formatDate(delivery),
      delivery.branchName ?? delivery.branchCode ?? '',
      delivery.quantity,
      DELIVERY_STATUS_LABELS[delivery.deductionStatus] ?? delivery.deductionStatus,
    ];
    const tail: CsvCell[] = [delivery.processedBy?.name ?? ''];
    if (delivery.deductions.length === 0) {
      rows.push([...head, '', '', '', '', '', '', '', ...tail]);
      continue;
    }
    for (const d of delivery.deductions) {
      rows.push([
        ...head,
        d.movementNumber,
        d.direction === 'exit' ? 'Salida' : 'Devolución',
        d.productCode,
        d.productName,
        d.direction === 'exit' ? -d.quantity : d.quantity,
        d.quantityBefore,
        d.quantityAfter,
        ...tail,
      ]);
    }
  }
  return rows;
}
