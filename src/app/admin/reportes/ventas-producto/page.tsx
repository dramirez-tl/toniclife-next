'use client';

// Ventas por producto con folio (CEDEAS, 21-oct-2026): el reporte del sistema
// anterior con el que las tiendas resurtían "lo mismo que vendí ayer". Cada
// producto vendido con la venta a la que pertenece (folio, fecha, hora,
// cliente, cantidad, importe, pago, vendedor), agrupado por producto con
// subtotales; día local de la sucursal; Excel VENTAS_POR_PRODUCTO.
// Almacén entra con reports:product_sales (mig 197), sin el resto de reportes.
//
// Piezas GRATIS de promociones de temporada (12-nov-2026): la 3.ª de un 3x2, la
// 6.ª de un "compra 5 y llévate 1" o un regalo por compra cuentan en Piezas
// (salieron de la existencia) y se distinguen con la columna Gratis, la etiqueta
// del renglón y el resumen por promoción. Al hacer clic en un renglón de ese
// resumen se abre una ventana con sus ventas, folio por folio, para aclaraciones
// (14-nov-2026).
//
// TIENDA EN LÍNEA (Sistemas, 23-nov-2026: "en ese reporte debe contar todo, también lo
// que se vende en línea y en POS"): el reporte solo sumaba caja. Ahora trae también los
// pedidos pagados de la tienda en línea (sucursal que los surte o donde se recogen, fecha
// del pedido); sus piezas cuentan en Piezas y se ven aparte en la columna En línea. El
// filtro Canal deja ver solo caja o solo la tienda (`lib/sales-channel`).

import { Fragment, useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useSalesByProductDetail } from '@/hooks/useReports';
import { BranchKindFilter } from '@/components/reports/BranchKindFilter';
import { branchKindParam, type BranchKindFilter as BranchKindValue } from '@/lib/reports/branch-kind';
import { useActiveBranches } from '@/hooks/useBranches';
import { reportsService } from '@/services/reports.service';
import { PermissionGuard } from '@/components/auth';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  ONLINE_TAG,
  SALES_CHANNEL_OPTIONS,
  channelCoverageText,
  isOnlineLine,
  linePaymentLabel,
  onlineOrdersText,
  salesChannelParam,
  type SalesChannelFilter,
} from '@/lib/sales-channel';
import type { FreeByPromotionRow, ProductSalesSummary, SalesByProductDetailQuery } from '@/types/reports';
import { FreePiecesDetailDialog } from './FreePiecesDetailDialog';
import { PAYMENT_LABELS, formatAmount, formatDateDisplay, formatUnits } from './format';

/** Mismo tope que el API. */
const MAX_RANGE_DAYS = 366;
const ALL_BRANCHES = '';

const pad = (n: number) => String(n).padStart(2, '0');
const toInputDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toInputDate(d);
}

export default function VentasProductoPage() {
  const { data: branches, isLoading: branchesLoading } = useActiveBranches();
  const [branchId, setBranchId] = useState(ALL_BRANCHES);
  // Por defecto AYER: lo que la tienda vendió el día anterior es lo que resurte hoy.
  const [dateFrom, setDateFrom] = useState(() => daysAgo(1));
  const [dateTo, setDateTo] = useState(() => daysAgo(1));
  const [search, setSearch] = useState('');
  // Por defecto TODO: caja + tienda en línea.
  const [channel, setChannel] = useState<SalesChannelFilter>('all');
  const [applied, setApplied] = useState<SalesByProductDetailQuery>(() => ({
    startDate: daysAgo(1),
    endDate: daysAgo(1),
  }));
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState(false);
  // Renglón de "Piezas gratis por promociones" abierto en la ventana del detalle.
  const [freeDetail, setFreeDetail] = useState<FreeByPromotionRow | null>(null);

  const branchOptions = useMemo(
    () => [
      { value: ALL_BRANCHES, label: 'Todas las sucursales' },
      ...(branches ?? []).map((b) => ({
        value: b.id,
        label: `${b.code} - ${b.name}${b.currencyCode ? ` (${b.currencyCode})` : ''}`,
      })),
    ],
    [branches],
  );

  // CEDIS / CEDEAS (29-nov-2026): se suma a lo aplicado y también viaja al Excel.
  const [branchKind, setBranchKind] = useState<BranchKindValue>('all');
  const query = useMemo<SalesByProductDetailQuery>(
    () => ({ ...applied, branchKind: branchKindParam(branchKind) }),
    [applied, branchKind],
  );
  const { data, isLoading, isFetching, error, refetch } = useSalesByProductDetail(query);

  const applyFilter = useCallback(
    (nextBranchId: string, from: string, to: string, nextSearch: string, nextChannel: SalesChannelFilter) => {
      if (!from || !to) {
        toast.error('Captura las fechas De y Hasta');
        return;
      }
      if (from > to) {
        toast.error('La fecha "De" no puede ser mayor que "Hasta"');
        return;
      }
      const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
      if (days > MAX_RANGE_DAYS) {
        toast.error(`El rango no puede exceder ${MAX_RANGE_DAYS} días`);
        return;
      }
      setDateFrom(from);
      setDateTo(to);
      setChannel(nextChannel);
      setExpanded(new Set());
      setFreeDetail(null);
      setApplied({
        startDate: from,
        endDate: to,
        ...(nextBranchId ? { branchId: nextBranchId } : {}),
        ...(nextSearch.trim() ? { search: nextSearch.trim() } : {}),
        ...(salesChannelParam(nextChannel) ? { channel: salesChannelParam(nextChannel) } : {}),
      });
    },
    [],
  );

  const handleDownload = async () => {
    if (!applied.startDate || !applied.endDate) {
      toast.error('Aplica un rango de fechas');
      return;
    }
    setDownloading(true);
    try {
      await reportsService.downloadSalesByProductDetailXlsx(query);
      toast.success('Excel generado');
    } catch {
      toast.error('No se pudo generar el Excel');
    } finally {
      setDownloading(false);
    }
  };

  const toggle = (productId: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });

  const products: ProductSalesSummary[] = data?.products ?? [];
  const totals = data?.totals;
  const freeByPromotion = data?.freeByPromotion ?? [];
  const totalFreeUnits = totals?.freeUnits ?? 0;
  const totalOnlineUnits = totals?.onlineUnits ?? 0;
  const totalOnlineSales = totals?.onlineSales ?? 0;
  const appliedChannel: SalesChannelFilter = applied.channel ?? 'all';
  const hasData = products.length > 0;
  const allBranches = !applied.branchId;
  const rangeLabel =
    applied.startDate === applied.endDate
      ? formatDateDisplay(applied.startDate)
      : `${formatDateDisplay(applied.startDate)} - ${formatDateDisplay(applied.endDate)}`;

  return (
    <PermissionGuard permissions={['reports:read', 'reports:product_sales']}>
      <div className="space-y-6 px-4 sm:px-6 lg:px-8 pb-8">
        {/* Header */}
        <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#3E667D] to-[#2f5165] px-6 py-6 shadow-lg">
          <div className="absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/5" />
          <div className="absolute -right-4 bottom-0 h-24 w-24 rounded-full bg-white/5" />
          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-white">Ventas por Producto</h1>
              <p className="text-sm text-white/70 mt-1">
                Cada producto vendido con el folio de su venta, en caja y en la tienda en línea, para resurtir lo
                mismo que se vendió
              </p>
            </div>
            <button
              onClick={handleDownload}
              disabled={!applied.startDate || isFetching || downloading}
              title="VENTAS_POR_PRODUCTO: hoja POR PRODUCTO (un renglón por venta con subtotales por producto; la columna CANAL dice si fue en caja o en la tienda en línea) + RESUMEN + GRATIS POR PROMOCIÓN (piezas que salieron gratis por promociones de temporada)"
              className="inline-flex items-center gap-2 rounded-lg bg-white text-[#2f5165] px-4 py-2.5 text-sm font-semibold shadow-sm hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap"
            >
              {downloading ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#2f5165] border-t-transparent" />
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                </svg>
              )}
              Excel
            </button>
          </div>
        </div>

        {/* Filtros */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 text-[#3E667D]">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" />
            </svg>
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Sucursal y fecha de venta</h2>
          </div>
          <div className="flex flex-col lg:flex-row gap-4 lg:items-end">
            <div className="lg:w-80">
              <label className="block text-xs font-medium text-gray-500 mb-1.5">Sucursal</label>
              <SearchableSelect
                options={branchOptions}
                value={branchId}
                onChange={setBranchId}
                showAllOption={false}
                placeholder={branchesLoading ? 'Cargando...' : 'Todas las sucursales'}
                disabled={branchesLoading}
              />
            </div>
            <div>
              <label htmlFor="vp-de" className="block text-xs font-medium text-gray-500 mb-1.5">De</label>
              <Input id="vp-de" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className="w-auto" />
            </div>
            <div>
              <label htmlFor="vp-hasta" className="block text-xs font-medium text-gray-500 mb-1.5">Hasta</label>
              <Input id="vp-hasta" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className="w-auto" />
            </div>
            <div className="lg:w-64">
              <label htmlFor="vp-busca" className="block text-xs font-medium text-gray-500 mb-1.5">Producto</label>
              <Input
                id="vp-busca"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applyFilter(branchId, dateFrom, dateTo, search, channel);
                }}
                placeholder="Clave o nombre (opcional)"
                maxLength={100}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-1">
              <button type="button" onClick={() => applyFilter(branchId, daysAgo(1), daysAgo(1), search, channel)} className="rounded-md border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
                Ayer
              </button>
              <button type="button" onClick={() => applyFilter(branchId, daysAgo(0), daysAgo(0), search, channel)} className="rounded-md border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
                Hoy
              </button>
              <button type="button" onClick={() => applyFilter(branchId, daysAgo(6), daysAgo(0), search, channel)} className="rounded-md border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
                Últimos 7 días
              </button>
            </div>
            <button
              onClick={() => applyFilter(branchId, dateFrom, dateTo, search, channel)}
              disabled={isFetching || !dateFrom || !dateTo}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#3E667D] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#2f5165] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all whitespace-nowrap"
            >
              {isFetching ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Cargando...
                </>
              ) : (
                'Aplicar'
              )}
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span id="vp-canal" className="text-xs font-medium text-gray-500">
              Canal
            </span>
            <div role="radiogroup" aria-labelledby="vp-canal" className="flex flex-wrap gap-1.5 text-xs">
              {SALES_CHANNEL_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={channel === o.value}
                  disabled={isFetching}
                  onClick={() => applyFilter(branchId, dateFrom, dateTo, search, o.value)}
                  className={`min-h-8 rounded-full px-3 py-1 font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
                    channel === o.value ? 'bg-[#3E667D] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <BranchKindFilter value={branchKind} onChange={setBranchKind} />
          <p className="mt-3 text-xs text-gray-400">
            {channelCoverageText(appliedChannel)} Las piezas que salieron gratis por una promoción de temporada (3x2,
            compra 5 y llévate 1, regalos) cuentan en Piezas y se muestran aparte en la columna Gratis
            {appliedChannel === 'pos' ? '.' : '; las de la tienda en línea también cuentan en Piezas y van en la columna En línea.'}
          </p>
        </div>

        {/* Resumen */}
        {data && totals && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">Productos</p>
              <p className="text-lg font-bold text-gray-900">{products.length}</p>
              <p className="text-xs text-gray-400 mt-1">{data.branchLabel} · {rangeLabel}</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">Ventas (folios)</p>
              <p className="text-lg font-bold text-gray-900">{totals.sales}</p>
              <p className="text-xs text-gray-400 mt-1">
                {totals.lines} renglones
                {totalOnlineSales > 0 ? (
                  <span className="font-medium text-sky-700"> · {onlineOrdersText(totalOnlineSales)}</span>
                ) : null}
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">Piezas</p>
              <p className="text-lg font-bold text-gray-900">{formatUnits(totals.units)}</p>
              <p className="text-xs text-gray-400 mt-1">
                {formatUnits(totals.points)} puntos
                {totalFreeUnits > 0 ? (
                  <span className="font-medium text-emerald-700"> · {formatUnits(totalFreeUnits)} gratis por promoción</span>
                ) : null}
                {totalOnlineUnits > 0 ? (
                  <span className="font-medium text-sky-700"> · {formatUnits(totalOnlineUnits)} de la tienda en línea</span>
                ) : null}
              </p>
            </div>
            <div className="rounded-xl border border-[#3E667D]/30 bg-[#3E667D] p-4 shadow-sm">
              <p className="text-xs font-medium text-white/70 uppercase tracking-wide mb-2">Importe</p>
              <p className="text-lg font-bold text-white">{formatAmount(totals.amount)}</p>
              <p className="text-xs text-white/70 mt-1">{allBranches ? 'en la moneda de cada sucursal' : 'moneda de la sucursal'}</p>
            </div>
          </div>
        )}

        {/* Piezas gratis por promociones de temporada: lo que regaló cada promoción */}
        {data && freeByPromotion.length > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-sm" data-testid="free-by-promotion">
            <h2 className="text-sm font-semibold text-emerald-900 uppercase tracking-wide">
              Piezas gratis por promociones de temporada · {formatUnits(totalFreeUnits)} piezas
            </h2>
            <p className="mt-1 text-xs text-emerald-900/80">
              Lo que salió sin cobrarse por una promoción (la 3.ª pieza de un 3x2, la 6.ª de un «compra 5 y llévate 1»,
              un regalo por compra). Ya está contado en Piezas; aquí se ve por promoción y producto. Haz clic en un
              renglón para ver sus ventas, folio por folio.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-emerald-900/70">
                    <th className="py-1.5 pr-4">Promoción</th>
                    <th className="py-1.5 pr-4">Clave</th>
                    <th className="py-1.5 pr-4">Producto</th>
                    <th className="py-1.5 pr-4 text-right">Ventas</th>
                    <th className="py-1.5 pr-4 text-right">Piezas gratis</th>
                    <th className="py-1.5 pr-4 text-right">Valor regalado</th>
                    <th className="py-1.5" />
                  </tr>
                </thead>
                <tbody className="text-gray-800">
                  {freeByPromotion.map((f) => (
                    <tr
                      key={`${f.promotionCode}-${f.productId}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`Ver las ventas de ${f.productSku} ${f.productName} con piezas gratis por ${f.promotionName}`}
                      onClick={() => setFreeDetail(f)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setFreeDetail(f);
                        }
                      }}
                      className="cursor-pointer border-t border-emerald-200/70 hover:bg-emerald-100/70 focus-visible:bg-emerald-100/70 focus-visible:outline-none"
                    >
                      <td className="py-1.5 pr-4">{f.promotionName}</td>
                      <td className="py-1.5 pr-4 font-mono text-gray-900 whitespace-nowrap">{f.productSku}</td>
                      <td className="py-1.5 pr-4">{f.productName}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{f.salesCount}</td>
                      <td className="py-1.5 pr-4 text-right font-semibold tabular-nums">{formatUnits(f.units)}</td>
                      <td className="py-1.5 pr-4 text-right tabular-nums">{formatAmount(f.giftedValue)}</td>
                      <td className="py-1.5 text-right text-xs text-[#3E667D] whitespace-nowrap">Ver ventas</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tabla */}
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          {isLoading || isFetching ? (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-gray-200 border-t-[#3E667D]" />
              <span className="text-sm text-gray-400">Cargando ventas...</span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <p className="text-sm text-red-500 font-medium">Error al cargar el reporte</p>
              <button onClick={() => refetch()} className="text-xs text-[#3E667D] hover:underline">
                Reintentar
              </button>
            </div>
          ) : !hasData ? (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <p className="text-sm text-gray-400">No hay ventas en el rango seleccionado</p>
              <p className="text-xs text-gray-300">Prueba con otras fechas, sucursal o producto</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table className="min-w-full">
                <TableHeader>
                  <TableRow className="border-b border-gray-200 bg-gray-50 hover:bg-gray-50">
                    {['Clave', 'Producto'].map((h) => (
                      <TableHead key={h} className="px-4 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        {h}
                      </TableHead>
                    ))}
                    {['Ventas', 'Piezas', 'Gratis', 'En línea', 'Importe', 'Puntos'].map((h) => (
                      <TableHead
                        key={h}
                        title={
                          h === 'Gratis'
                            ? 'Piezas que salieron gratis por una promoción de temporada (ya incluidas en Piezas)'
                            : h === 'En línea'
                              ? 'Piezas de pedidos de la tienda en línea (ya incluidas en Piezas)'
                              : undefined
                        }
                        className="px-4 py-3.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap"
                      >
                        {h}
                      </TableHead>
                    ))}
                    <TableHead className="px-4 py-3.5" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((p, idx) => {
                    const open = expanded.has(p.productId);
                    return (
                      <Fragment key={p.productId}>
                        <TableRow
                          className={`border-b border-gray-100 transition-colors hover:bg-[#3E667D]/[0.03] cursor-pointer ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}`}
                          onClick={() => toggle(p.productId)}
                        >
                          <TableCell className="px-4 py-3 text-sm font-mono font-medium text-gray-900 whitespace-nowrap">{p.productSku}</TableCell>
                          <TableCell className="px-4 py-3 text-sm text-gray-700">{p.productName}</TableCell>
                          <TableCell className="px-4 py-3 text-sm text-right text-gray-600 tabular-nums">{p.salesCount}</TableCell>
                          <TableCell className="px-4 py-3 text-sm text-right font-semibold text-gray-900 tabular-nums">{formatUnits(p.units)}</TableCell>
                          <TableCell className="px-4 py-3 text-sm text-right tabular-nums">
                            {(p.freeUnits ?? 0) > 0 ? (
                              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                                {formatUnits(p.freeUnits ?? 0)}
                              </span>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-sm text-right tabular-nums">
                            {(p.onlineUnits ?? 0) > 0 ? (
                              <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">
                                {formatUnits(p.onlineUnits ?? 0)}
                              </span>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-sm text-right text-gray-900 tabular-nums">{formatAmount(p.amount)}</TableCell>
                          <TableCell className="px-4 py-3 text-sm text-right text-gray-600 tabular-nums">{formatUnits(p.points)}</TableCell>
                          <TableCell className="px-4 py-3 whitespace-nowrap text-right">
                            <span className="text-xs text-[#3E667D] hover:underline">{open ? 'Ocultar' : 'Ver ventas'}</span>
                          </TableCell>
                        </TableRow>
                        {open && (
                          <TableRow className="bg-[#3E667D]/[0.03] hover:bg-[#3E667D]/[0.03]">
                            <TableCell colSpan={9} className="px-6 py-2">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-gray-500">
                                    <th className="py-1 pr-3 text-left font-medium">Folio</th>
                                    <th className="py-1 pr-3 text-left font-medium">Fecha</th>
                                    <th className="py-1 pr-3 text-left font-medium">Hora</th>
                                    <th className="py-1 pr-3 text-left font-medium">Cliente</th>
                                    <th className="py-1 pr-3 text-right font-medium">Cant</th>
                                    <th className="py-1 pr-3 text-right font-medium">Precio</th>
                                    <th className="py-1 pr-3 text-right font-medium">Importe</th>
                                    <th className="py-1 pr-3 text-left font-medium">Promoción</th>
                                    <th className="py-1 pr-3 text-left font-medium">Pago</th>
                                    <th className="py-1 pr-3 text-left font-medium">Vendedor</th>
                                    {allBranches && <th className="py-1 text-left font-medium">Sucursal</th>}
                                  </tr>
                                </thead>
                                <tbody className="text-gray-700">
                                  {p.lines.map((l, i) => (
                                    <tr
                                      key={`${l.saleId}-${i}`}
                                      className={`border-t border-gray-100 ${l.freeByPromotion ? 'bg-emerald-50' : ''}`}
                                    >
                                      <td className="py-1 pr-3 font-mono text-gray-900 whitespace-nowrap">
                                        {l.saleNumber}
                                        {isOnlineLine(l) ? (
                                          <span className="ml-1.5 inline-flex items-center rounded-full bg-sky-100 px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-sky-800">
                                            {ONLINE_TAG}
                                          </span>
                                        ) : null}
                                      </td>
                                      <td className="py-1 pr-3 whitespace-nowrap">{formatDateDisplay(l.saleDate)}</td>
                                      <td className="py-1 pr-3 whitespace-nowrap">{l.saleTime}</td>
                                      <td className="py-1 pr-3">
                                        {l.customerNumber ? <span className="font-mono text-gray-500">{l.customerNumber} </span> : null}
                                        {l.customerName}
                                      </td>
                                      <td className="py-1 pr-3 text-right tabular-nums">{formatUnits(l.quantity)}</td>
                                      <td className="py-1 pr-3 text-right tabular-nums">{formatAmount(l.unitPrice)}</td>
                                      <td className="py-1 pr-3 text-right tabular-nums font-medium">{formatAmount(l.total)}</td>
                                      <td className="py-1 pr-3">
                                        {l.freeByPromotion ? (
                                          <span className="mr-1 inline-flex items-center rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                                            Gratis
                                          </span>
                                        ) : null}
                                        {l.promotionName || l.promotionCode ? (
                                          <span className={l.freeByPromotion ? 'text-emerald-900' : 'text-gray-500'}>
                                            {l.promotionName || l.promotionCode}
                                          </span>
                                        ) : !l.freeByPromotion ? (
                                          <span className="text-gray-300">—</span>
                                        ) : null}
                                      </td>
                                      <td className="py-1 pr-3 whitespace-nowrap">{linePaymentLabel(l, PAYMENT_LABELS)}</td>
                                      <td className="py-1 pr-3 whitespace-nowrap">{l.sellerName || '—'}</td>
                                      {allBranches && <td className="py-1 whitespace-nowrap">{l.branchCode} {l.branchName}</td>}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
                {totals && (
                  <TableFooter className="bg-transparent">
                    <TableRow className="border-t-2 border-[#3E667D]/20 bg-[#3E667D]/[0.04] hover:bg-[#3E667D]/[0.04]">
                      <TableCell colSpan={2} className="px-4 py-4 text-sm font-bold text-[#3E667D]">
                        TOTAL ({products.length} {products.length === 1 ? 'producto' : 'productos'})
                      </TableCell>
                      <TableCell className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums">{totals.sales}</TableCell>
                      <TableCell className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums">{formatUnits(totals.units)}</TableCell>
                      <TableCell className="px-4 py-4 text-sm text-right font-bold text-emerald-700 tabular-nums">
                        {totalFreeUnits > 0 ? formatUnits(totalFreeUnits) : '—'}
                      </TableCell>
                      <TableCell className="px-4 py-4 text-sm text-right font-bold text-sky-700 tabular-nums">
                        {totalOnlineUnits > 0 ? formatUnits(totalOnlineUnits) : '—'}
                      </TableCell>
                      <TableCell className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums">{formatAmount(totals.amount)}</TableCell>
                      <TableCell className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums">{formatUnits(totals.points)}</TableCell>
                      <TableCell className="px-4 py-4" />
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          )}
        </div>

        {freeDetail && data && (
          <FreePiecesDetailDialog
            key={`${freeDetail.promotionCode}-${freeDetail.productId}`}
            row={freeDetail}
            product={products.find((p) => p.productId === freeDetail.productId)}
            scopeLabel={`${data.branchLabel} · ${rangeLabel}`}
            showBranch={allBranches}
            onClose={() => setFreeDetail(null)}
          />
        )}
      </div>
    </PermissionGuard>
  );
}
