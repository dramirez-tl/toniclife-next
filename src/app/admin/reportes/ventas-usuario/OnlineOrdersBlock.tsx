'use client';

// OnlineOrdersBlock — pedidos de la TIENDA EN LÍNEA del distribuidor consultado, dentro de
// «Ventas por Usuario» (3-dic-2026, Call Center vía Sistemas: "este ID tiene ventas del Buen Fin
// pero en mis reportes no aparece ninguna"). El reporte solo trae ventas de caja; quien compró en
// línea —o a quien otro distribuidor le compró— salía en blanco y Call Center no abre Pedidos.
//
// Solo lectura. Aparece cuando el filtro es un número de distribuidor y hay pedidos en esas
// fechas; sin pedidos, sin permiso (orders:read) o con un servidor anterior no pinta nada.

import Link from 'next/link';
import { useAppSelector } from '@/store/hooks';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import { useOrders } from '@/hooks/useOrders';
import { DEFAULT_TIMEZONE, formatDateTimeLocal } from '@/lib/timezone-utils';
import {
  ONLINE_ORDERS_LIMIT,
  distributorNumberOf,
  onlineOrdersTitle,
  orderStateText,
  ordersOfDistributor,
  otherPartyNote,
  pointsFor,
} from '@/lib/reports/online-orders';
import type { Order } from '@/types/order';

const TH = 'px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-500 whitespace-nowrap';
const TD = 'whitespace-nowrap px-4 py-2.5 text-sm';

function money(order: Order): string {
  const currency = order.currencyCode === 'USD' ? 'USD' : 'MXN';
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency, minimumFractionDigits: 2 }).format(
    Number(order.total) || 0,
  );
}

const stateClass = (order: Order): string =>
  order.status === 'cancelled'
    ? 'bg-red-100 text-red-700'
    : order.paymentStatus === 'paid'
      ? 'bg-green-100 text-green-700'
      : 'bg-yellow-100 text-yellow-800';

interface Props {
  /** Lo aplicado en el filtro «Distribuidor» (número o texto libre). */
  customer: string;
  /** Fechas del periodo consultado (YYYY-MM-DD), tal como las da la tabla de periodos. */
  start: string;
  end: string;
}

export function OnlineOrdersBlock({ customer, start, end }: Props) {
  const permissions = useAppSelector(selectUserPermissions);
  const roles = useAppSelector(selectUserRoles);
  const isSuper = roles.includes('super_admin');
  const can = (code: string) => isSuper || permissions.includes(code) || permissions.includes('orders:*');
  const canRead = can('orders:read');
  // La ficha del pedido vive en Pedidos, que pide orders:update (Call Center no la abre).
  const canOpen = can('orders:update');

  const number = distributorNumberOf(customer);
  const enabled = canRead && !!number && !!start && !!end;
  const { data } = useOrders(
    { search: number ?? '', dateFrom: start, dateTo: end, limit: ONLINE_ORDERS_LIMIT, sortBy: 'createdAt', sortOrder: 'desc' },
    enabled,
  );

  if (!enabled || !number) return null;
  const orders = ordersOfDistributor(data?.data, number);
  if (orders.length === 0) return null;
  const truncated = (data?.total ?? 0) > (data?.data?.length ?? 0);

  return (
    <div className="overflow-hidden rounded-xl border border-[#3E667D]/30 bg-white shadow-sm" data-testid="online-orders-block">
      <div className="border-b border-[#3E667D]/20 bg-[#3E667D]/[0.06] px-6 py-3">
        <p className="text-sm font-semibold text-[#2f5165]">
          Tienda en línea: {onlineOrdersTitle(orders.length)} de #{number} en este periodo
        </p>
        <p className="mt-0.5 text-xs text-gray-600">
          Son compras de la tienda en línea, no de caja: no están en la tabla de abajo ni sumadas en los totales.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 text-left">
              <th className={TH}>Fecha</th>
              <th className={TH}>Folio</th>
              <th className={TH}>Estado</th>
              <th className={TH}>Quién</th>
              <th className={`${TH} text-right`}>Puntos</th>
              <th className={`${TH} text-right`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const note = otherPartyNote(order, number);
              const points = pointsFor(order, number);
              return (
                <tr key={order.id} className="border-b border-gray-100 last:border-b-0">
                  <td className={`${TD} text-gray-600`}>{formatDateTimeLocal(order.createdAt, DEFAULT_TIMEZONE)}</td>
                  <td className={`${TD} font-mono font-medium text-[#3E667D]`}>
                    {canOpen ? (
                      <Link href={`/admin/pedidos/${order.id}`} className="hover:underline">
                        {order.orderNumber}
                      </Link>
                    ) : (
                      order.orderNumber
                    )}
                  </td>
                  <td className={TD}>
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${stateClass(order)}`}>
                      {orderStateText(order)}
                    </span>
                  </td>
                  <td className={`${TD} text-gray-700`}>{note || 'Lo compró con su cuenta'}</td>
                  <td className={`${TD} text-right tabular-nums text-gray-700`}>
                    {points === null ? '—' : points.toLocaleString('es-MX', { maximumFractionDigits: 2 })}
                  </td>
                  <td className={`${TD} text-right font-medium tabular-nums text-gray-900`}>{money(order)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {truncated && (
        <p className="border-t border-gray-100 px-6 py-2 text-xs text-gray-500">
          Se muestran los más recientes; puede haber más pedidos en estas fechas.
        </p>
      )}
    </div>
  );
}
