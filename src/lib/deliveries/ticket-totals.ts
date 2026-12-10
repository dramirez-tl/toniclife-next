// ticket-totals.ts - Desglose del total en el ticket de una entrega (Inventario › Entregas).
//
// EE. UU., 10-dic-2026: «no se ven los tax en el recibo». El ticket solo imprimía
// el TOTAL: en un pedido web de EE. UU. las partidas sumaban 200.00 y el total
// decía 216.50, sin explicar los 16.50 de impuesto. Lo mismo pasaba con el envío
// (un pedido de 117.00 con 20.00 de envío salía con TOTAL 137.00).
//
// Qué se imprime, con lo que manda el API en la entrega:
//   - Pedido web: las partidas suman el SUBTOTAL y el total es
//     subtotal − descuento + impuesto + envío. Si hay algo además del subtotal
//     se listan SUBTOTAL, DESCUENTO, TAX y ENVÍO antes del TOTAL (solo los que
//     aplican). Si no hay nada que desglosar, el ticket queda como siempre.
//   - Venta de caja: el total de cada partida YA trae el impuesto, así que las
//     partidas suman el TOTAL. Donde el impuesto se añade al precio (EE. UU.)
//     se informa debajo del TOTAL cuánto de ese total es impuesto. Donde el
//     precio ya incluye el IVA (México) el ticket no cambia.
//
// Nunca se imprimen filas que no sumen el TOTAL: si los importes no cuadran al
// centavo (o el API todavía no los manda) no se desglosa nada.
//
// Puro (sin DOM) para probarlo con vitest (ticket-totals.test.ts).

import type { Delivery } from '@/types/deliveries';
import { saleTaxIncludedInPrice } from '@/lib/pos-ticket-totals';

export type TicketTotalsRowKind = 'subtotal' | 'discount' | 'tax' | 'shipping' | 'tax_included';

export interface TicketTotalsRow {
  kind: TicketTotalsRowKind;
  label: string;
  /** Con signo: el descuento va en negativo. */
  amount: number;
}

export interface DeliveryTicketTotals {
  /** Filas antes del TOTAL; sumadas dan el TOTAL. */
  before: TicketTotalsRow[];
  /** Filas informativas debajo del TOTAL (no se suman). */
  after: TicketTotalsRow[];
}

export type TicketTotalsSource = Pick<
  Delivery,
  | 'kind'
  | 'saleTotal'
  | 'currencyCode'
  | 'saleSubtotal'
  | 'saleDiscountAmount'
  | 'saleTaxAmount'
  | 'saleShippingAmount'
>;

/** Medio centavo más el ruido binario de sumar importes a dos decimales. */
const CENT_EPS = 0.006;

const amount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'string' ? parseFloat(value) : Number(value);
  return Number.isFinite(n) ? n : null;
};

/** A centavos y sin −0. */
const cents = (n: number): number => Math.round(n * 100) / 100 + 0;

const none = (): DeliveryTicketTotals => ({ before: [], after: [] });

export function deliveryTicketTotals(d: TicketTotalsSource): DeliveryTicketTotals {
  const subtotal = amount(d.saleSubtotal);
  const tax = amount(d.saleTaxAmount);
  const total = amount(d.saleTotal);
  // Un API anterior no manda el desglose: el ticket queda como siempre.
  if (subtotal === null || tax === null || total === null) return none();
  const discount = Math.max(0, amount(d.saleDiscountAmount) ?? 0);
  const shipping = Math.max(0, amount(d.saleShippingAmount) ?? 0);

  // ¿El impuesto se añade al precio (EE. UU.) o el precio ya lo incluye (México)?
  const taxAdded = !saleTaxIncludedInPrice({
    subtotal,
    discountAmount: discount,
    taxAmount: tax,
    total,
    currencyCode: d.currencyCode,
  });
  const taxName = taxAdded ? 'TAX' : 'IMPUESTO';

  if (d.kind !== 'order') {
    // Venta de caja: las partidas ya suman el TOTAL con el impuesto dentro.
    if (!taxAdded || !(tax > 0)) return none();
    return { before: [], after: [{ kind: 'tax_included', label: `INCLUYE ${taxName}`, amount: cents(tax) }] };
  }

  // Pedido web: nada que desglosar si el total es la suma de las partidas.
  if (!(tax > 0) && !(shipping > 0) && !(discount > 0)) return none();
  if (Math.abs(subtotal - discount + tax + shipping - total) >= CENT_EPS) return none();

  const before: TicketTotalsRow[] = [{ kind: 'subtotal', label: 'SUBTOTAL', amount: cents(subtotal) }];
  if (discount > 0) before.push({ kind: 'discount', label: 'DESCUENTO', amount: cents(-discount) });
  if (tax > 0) before.push({ kind: 'tax', label: taxName, amount: cents(tax) });
  if (shipping > 0) before.push({ kind: 'shipping', label: 'ENVÍO', amount: cents(shipping) });
  return { before, after: [] };
}
