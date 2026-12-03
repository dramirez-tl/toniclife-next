// online-orders.ts — Pedidos EN LÍNEA de un distribuidor dentro de «Ventas por Usuario»
// (3-dic-2026, Call Center vía Sistemas: "este ID tiene ventas del Buen Fin pero en mis reportes
// no aparece ninguna"). Ese reporte solo trae ventas de CAJA; lo comprado en la tienda en línea
// vive en Pedidos, pantalla que Call Center no abre. Aquí va la lógica de ese bloque, sin React.
//
// Un pedido tiene dos personas: su TITULAR (a quien se le registran la compra y los puntos) y,
// si se lo compró otro distribuidor, QUIEN PAGÓ. El bloque enseña los dos casos y dice cuál es.

import type { Order } from '@/types/order';

/** Pedidos que se piden al servidor por consulta (el tope del API). */
export const ONLINE_ORDERS_LIMIT = 100;

/** "1767409", "#1767409" → "1767409". null si lo aplicado no es un número de distribuidor. */
export function distributorNumberOf(text: string | null | undefined): string | null {
  const match = /^#?\s?(\d{1,12})$/.exec((text ?? '').trim());
  return match ? match[1] : null;
}

const same = (a: string | null | undefined, b: string) => (a ?? '').trim() === b;

export type OnlineOrderRole = 'holder' | 'purchaser';

/** Qué es ese número en el pedido: su titular, quien lo pagó, o nada (null). */
export function roleInOrder(order: Order, customerNumber: string): OnlineOrderRole | null {
  if (same(order.customer?.customerNumber, customerNumber)) return 'holder';
  if (same(order.purchase?.beneficiary?.customerNumber, customerNumber)) return 'holder';
  if (same(order.purchase?.purchaser?.customerNumber, customerNumber)) return 'purchaser';
  return null;
}

/**
 * De lo que devuelve el buscador de pedidos, los de ESE distribuidor. El buscador también trae
 * folios que terminan en esos dígitos; aquí se descartan.
 */
export function ordersOfDistributor(orders: Order[] | null | undefined, customerNumber: string): Order[] {
  return (orders ?? []).filter((order) => roleInOrder(order, customerNumber) !== null);
}

const party = (p: { customerNumber?: string | null; name?: string | null } | null | undefined): string =>
  [(p?.customerNumber ?? '').trim() ? `#${(p?.customerNumber ?? '').trim()}` : '', (p?.name ?? '').trim()]
    .filter(Boolean)
    .join(' ');

/** "Lo pagó #900101 Nombre" / "Para #900102 Nombre"; vacío si lo compró su propio titular. */
export function otherPartyNote(order: Order, customerNumber: string): string {
  if (!order.purchase) return '';
  const role = roleInOrder(order, customerNumber);
  if (role === 'holder') {
    return `Lo pagó ${party(order.purchase.purchaser) || 'otro distribuidor'}`;
  }
  if (role === 'purchaser') {
    return `Para ${party(order.purchase.beneficiary) || 'otro distribuidor'}`;
  }
  return '';
}

/** Los puntos de un pedido cuentan cuando está pagado y no se canceló. */
export function countsForPoints(order: Order): boolean {
  return order.status !== 'cancelled' && order.paymentStatus === 'paid';
}

/** Puntos que el pedido le dio a ESE distribuidor: solo si es el titular y el pedido cuenta. */
export function pointsFor(order: Order, customerNumber: string): number | null {
  if (roleInOrder(order, customerNumber) !== 'holder' || !countsForPoints(order)) return null;
  return Number(order.totalPoints) || 0;
}

export const ONLINE_ORDER_STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  paid: 'Pagado',
  processing: 'Procesando',
  shipped: 'Enviado',
  in_transit: 'En tránsito',
  delivered: 'Entregado',
  completed: 'Completado',
  cancelled: 'Cancelado',
};

export const ONLINE_ORDER_PAYMENT_LABEL: Record<string, string> = {
  paid: 'Pagado',
  partial: 'Pago parcial',
  pending: 'Sin pagar',
  refunded: 'Reembolsado',
  failed: 'Pago fallido',
};

/** "Confirmado · Pagado", "Pendiente · Sin pagar", "Cancelado". */
export function orderStateText(order: Order): string {
  const status = ONLINE_ORDER_STATUS_LABEL[order.status] ?? order.status;
  if (order.status === 'cancelled' || !order.paymentStatus) return status;
  const payment = ONLINE_ORDER_PAYMENT_LABEL[order.paymentStatus] ?? order.paymentStatus;
  return `${status} · ${payment}`;
}

/** Para el encabezado del bloque: "1 pedido" / "3 pedidos". */
export function onlineOrdersTitle(count: number): string {
  return count === 1 ? '1 pedido' : `${count.toLocaleString('es-MX')} pedidos`;
}
