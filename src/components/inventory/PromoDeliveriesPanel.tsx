// PromoDeliveriesPanel — Kardex de una clave de PROMOCIÓN (Operaciones,
// 28-dic-2026). La promo no lleva existencia propia: al entregarla la caja
// descuenta el producto que se regala. Aquí se listan sus entregas y ese
// descuento. Es SOLO consulta: no genera ninguna salida de inventario.
'use client';

import Link from 'next/link';
import { GiftIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, DataTablePagination, type DataTableColumn } from '@/components/ui/DataTable';
import { usePromoDeliveries } from '@/hooks/useInventory';
import { inventoryService } from '@/services/inventory.service';
import { DEFAULT_TIMEZONE, getTimezoneShortLabel } from '@/lib/timezone-utils';
import {
  DELIVERY_STATUS_COLORS,
  DELIVERY_STATUS_HINTS,
  DELIVERY_STATUS_LABELS,
  deliveriesSummaryText,
  stockChangeText,
} from '@/lib/inventory/kardex-promo';
import type { PromoDeliveryDeductionDto, PromoDeliveryDto } from '@/types/inventory';

export const PROMO_DELIVERIES_PAGE_SIZE = 50;

interface PromoDeliveriesPanelProps {
  productId: string;
  productCode?: string;
  branchId?: string;
  fromDate?: string;
  toDate?: string;
  page: number;
  onPageChange: (page: number) => void;
  /** Zona horaria de una sucursal por su id (para mostrar la hora local). */
  timezoneOf: (branchId: string) => string | undefined;
}

const fmt = (n: number) => n.toLocaleString('es-MX');

function DeductionLine({ deduction, branchId }: { deduction: PromoDeliveryDeductionDto; branchId: string }) {
  const isReturn = deduction.direction === 'return';
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
      {isReturn && (
        <span className="inline-flex items-center px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded text-[11px] font-medium">
          Devuelto
        </span>
      )}
      <Link
        href={`/admin/inventario/kardex/${deduction.productId}?branch=${branchId}`}
        title="Ver el kardex de este producto en la sucursal"
        className="text-primary hover:underline"
      >
        <span className="font-mono font-medium">{deduction.productCode}</span>{' '}
        <span>{deduction.productName}</span>
      </Link>
      <span className={`font-mono font-bold ${isReturn ? 'text-green-600' : 'text-red-600'}`}>
        {isReturn ? '+' : '−'}
        {fmt(deduction.quantity)}
      </span>
      <span className="font-mono text-xs text-gray-500 whitespace-nowrap">({stockChangeText(deduction)})</span>
      {deduction.shared && (
        <span className="text-xs text-gray-500" title="El mismo renglón del kardex incluye otra pieza de esta venta.">
          compartido
        </span>
      )}
      {!deduction.exact && (
        <span
          className="text-xs text-amber-700"
          title="Se dedujo por descarte: la promoción cambió de producto después de esta venta."
        >
          por descarte
        </span>
      )}
    </div>
  );
}

export function PromoDeliveriesPanel({
  productId,
  productCode,
  branchId,
  fromDate,
  toDate,
  page,
  onPageChange,
  timezoneOf,
}: PromoDeliveriesPanelProps) {
  const { data, isLoading, isError, refetch } = usePromoDeliveries(productId, {
    branchId: branchId || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    page,
    limit: PROMO_DELIVERIES_PAGE_SIZE,
  });

  const columns: DataTableColumn<PromoDeliveryDto>[] = [
    {
      key: 'saleNumber',
      header: 'Folio de venta',
      render: (d) => (
        <span className="font-mono text-sm font-medium text-gray-900 whitespace-nowrap">{d.saleNumber}</span>
      ),
    },
    {
      key: 'deliveredAt',
      header: 'Fecha',
      render: (d) => {
        const tz = timezoneOf(d.branchId) || DEFAULT_TIMEZONE;
        return (
          <span className="text-sm text-gray-600 whitespace-nowrap">
            {inventoryService.formatDateTime(d.deliveredAt, tz)}
            <span className="text-gray-400"> · {getTimezoneShortLabel(tz)}</span>
          </span>
        );
      },
    },
    {
      key: 'branch',
      header: 'Sucursal',
      render: (d) => (
        <span className="text-sm text-gray-700 whitespace-nowrap">{d.branchName || d.branchCode || '—'}</span>
      ),
    },
    {
      key: 'quantity',
      header: 'Piezas',
      headerClassName: 'text-center',
      cellClassName: 'text-center',
      render: (d) => <span className="font-mono font-semibold text-gray-900">{fmt(d.quantity)}</span>,
    },
    {
      // Antes de «Se descontó de»: en una laptop la tabla se desliza y el estado no debe quedar oculto.
      key: 'status',
      header: 'Estado',
      render: (d) => (
        <span
          title={DELIVERY_STATUS_HINTS[d.deductionStatus]}
          className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${DELIVERY_STATUS_COLORS[d.deductionStatus] ?? 'bg-gray-100 text-gray-700'}`}
        >
          {DELIVERY_STATUS_LABELS[d.deductionStatus] ?? d.deductionStatus}
        </span>
      ),
    },
    {
      key: 'deductions',
      header: 'Se descontó de',
      // Ancho mínimo: en pantallas chicas la tabla se desliza en vez de apretar esta columna.
      cellClassName: 'min-w-[22rem]',
      render: (d) =>
        d.deductions.length > 0 ? (
          <div className="flex flex-col gap-1">
            {d.deductions.map((deduction) => (
              <DeductionLine key={deduction.detailId} deduction={deduction} branchId={d.branchId} />
            ))}
          </div>
        ) : (
          <span className="text-sm text-gray-500">{DELIVERY_STATUS_HINTS[d.deductionStatus]}</span>
        ),
    },
    {
      key: 'movement',
      header: '# Movimiento',
      render: (d) => {
        const seen = new Map<string, PromoDeliveryDeductionDto>();
        d.deductions.forEach((x) => {
          if (!seen.has(x.movementId)) seen.set(x.movementId, x);
        });
        if (seen.size === 0) return <span className="text-gray-400">—</span>;
        return (
          <div className="flex flex-col gap-1">
            {[...seen.values()].map((x) => (
              <a
                key={x.movementId}
                href={`/admin/inventario/${x.direction === 'exit' ? 'salidas' : 'entradas'}/${x.movementId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-sm text-primary hover:underline whitespace-nowrap"
              >
                {x.movementNumber}
              </a>
            ))}
          </div>
        );
      },
    },
    {
      key: 'processedBy',
      header: 'Procesado por',
      render: (d) => <span className="text-sm text-gray-600">{d.processedBy?.name || '—'}</span>,
    },
  ];

  return (
    <div className="mb-6 space-y-4">
      <div className="flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
        <InformationCircleIcon className="h-5 w-5 shrink-0 mt-0.5" />
        <p>
          <span className="font-semibold">{productCode || 'Esta clave'} es una promoción: no lleva existencia propia.</span>{' '}
          Al entregarla, la caja descuenta del inventario el producto que se regala. Aquí se ven sus entregas y de qué
          producto se descontó cada una. Es solo consulta: no genera otra salida de inventario.
        </p>
      </div>

      {isError ? (
        <Card>
          <CardContent className="p-6 text-center">
            <h3 className="text-lg font-semibold text-gray-900 mb-1">No se pudieron cargar las entregas</h3>
            <p className="text-gray-500 text-sm mb-4">Intenta de nuevo.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900">
                <GiftIcon className="h-5 w-5 text-primary" />
                Entregas de la promoción
              </h2>
              {data && <p className="text-sm text-gray-600">{deliveriesSummaryText(data)}</p>}
            </div>
            <DataTable<PromoDeliveryDto>
              columns={columns}
              data={data?.deliveries ?? []}
              getRowKey={(d) => d.saleId}
              isLoading={isLoading}
              loadingRows={8}
              minWidthClassName="min-w-[1280px]"
              sortingMode="server"
              emptyState={
                <div className="py-14 px-6 text-center">
                  <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-full mb-4">
                    <GiftIcon className="h-8 w-8 text-gray-400" />
                  </div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-1">Sin entregas</h3>
                  <p className="text-gray-500 text-sm max-w-md mx-auto">
                    {branchId || fromDate || toDate
                      ? 'No hay entregas de esta promoción con los filtros elegidos.'
                      : 'Esta promoción todavía no se ha entregado en ninguna caja.'}
                  </p>
                </div>
              }
            />
            {(data?.total ?? 0) > 0 && (
              <DataTablePagination
                currentPage={page}
                pageSize={PROMO_DELIVERIES_PAGE_SIZE}
                totalItems={data?.total ?? 0}
                onPageChange={onPageChange}
                isLoading={isLoading}
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
