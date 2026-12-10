'use client';

import Link from 'next/link';

import { Fragment, Suspense, useState, useMemo, useCallback, useEffect } from 'react';
import { useSalesByBranch } from '@/hooks/useReports';
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { usePeriods, useCurrentPeriod } from '@/hooks/useMlmPeriods';
import { reportsService } from '@/services/reports.service';
import { branchChannelSplit, channelSplitByCurrency } from '@/lib/sales-channel-split';
import {
  SALES_COUNTRIES,
  salesCountriesLabel,
  salesCountriesParam,
  salesCountrySuffix,
  toggleSalesCountry,
} from '@/lib/sales-country-filter';
import {
  branchKindParam,
  branchKindSuffix,
  type BranchKindFilter as BranchKindValue,
} from '@/lib/reports/branch-kind';
import {
  DEFAULT_ONLINE_AS,
  SALES_BLOCK_DESCRIPTION,
  SALES_BLOCK_LABEL,
  SALES_BLOCK_ROW_LABEL,
  groupBranchesByBlock,
  onlineAsParam,
  parseOnlineAs,
  salesBlockCount,
  salesBlockOf,
  servedOnlineAs,
  type OnlineAs,
} from '@/lib/reports/online-store';
import { BranchKindFilter } from '@/components/reports/BranchKindFilter';
import { OnlineAsFilter } from '@/components/reports/OnlineAsFilter';
import type { BranchKindSummary } from '@/types/reports';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import type { MlmPeriod } from '@/types/mlm-periods';
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';

type CurrencyCode = 'MXN' | 'USD' | 'COP' | 'GTQ';

const CURRENCY_CONFIG: { key: CurrencyCode; label: string; flag: string }[] = [
  { key: 'MXN', label: 'Pesos MXN', flag: '🇲🇽' },
  { key: 'USD', label: 'Dólares USD', flag: '🇺🇸' },
  { key: 'COP', label: 'Pesos COP', flag: '🇨🇴' },
  { key: 'GTQ', label: 'Quetzales GTQ', flag: '🇬🇹' },
];

function formatCurrency(value: number, currency: CurrencyCode = 'MXN'): string {
  const localeMap: Record<string, string> = { MXN: 'es-MX', USD: 'en-US', COP: 'es-CO', GTQ: 'es-GT' };
  return new Intl.NumberFormat(localeMap[currency] ?? 'es-MX', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(value);
}

/** Tipo de cambio a MXN: 2 decimales (USD/GTQ) y hasta 4 cuando es muy chico (COP). */
function formatRate(rate: number): string {
  return rate.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: rate < 1 ? 4 : 2,
  });
}

function formatDateDisplay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

/** Extract YYYY-MM-DD from any date string (ISO or plain) */
function toDateOnly(dateStr: string): string {
  return dateStr.slice(0, 10);
}

/** YYYY-MM-DD de hace `n` días en la hora local del navegador (inputs de fecha). */
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Periodo de negocio (26→25) o día/rango de fechas, como el reporte diario del sistema anterior. */
type FilterMode = 'period' | 'dates';

/** Mismo tope que el API para el Excel por rango. */
const MAX_RANGE_DAYS = 366;
/** Tope del Excel por día (una columna por día); el mismo que valida el API. */
const DAILY_XLSX_MAX_DAYS = 92;

function getCurrencyTotal(branch: Record<string, unknown>, key: CurrencyCode): number {
  const map: Record<CurrencyCode, string> = { MXN: 'totalMxn', USD: 'totalUsd', COP: 'totalCop', GTQ: 'totalGtq' };
  return Number(branch[map[key]] ?? 0);
}

/** Moneda de la sucursal para mostrar su parte en línea (MXN si el API no la manda). */
function branchCurrency(code: string | undefined): CurrencyCode {
  return CURRENCY_CONFIG.some((c) => c.key === code) ? (code as CurrencyCode) : 'MXN';
}

/** Columnas de la tabla: sucursal + monedas + caja + en línea + ventas + periodo + corte. */
const TABLE_COLUMNS = CURRENCY_CONFIG.length + 6;

type KindAmount = 'total' | 'posTotal' | 'onlineTotal';

/**
 * Importes de un tipo de sucursal para su tarjeta: el consolidado en pesos cuando el rango es de
 * un periodo (hay tasa); si no, una cifra por moneda (nunca se suman pesos con dólares).
 */
function kindAmounts(kind: BranchKindSummary, pick: KindAmount): string[] {
  const consolidated =
    pick === 'total' ? kind.totalMxn : pick === 'posTotal' ? kind.posTotalMxn : kind.onlineTotalMxn;
  if (consolidated !== null && consolidated !== undefined) return [formatCurrency(consolidated, 'MXN')];
  // Sin consolidado cada cifra dice su moneda: "$1,000.00" puede ser pesos o dólares.
  const parts = kind.byCurrency
    .filter((c) => c[pick] !== 0)
    .map((c) => `${formatCurrency(c[pick], branchCurrency(c.currencyCode))} ${c.currencyCode}`);
  return parts.length > 0 ? parts : [formatCurrency(0, 'MXN')];
}

/** Lo normal no se escribe en la dirección: solo `?onlineAs=store` (la tienda en línea aparte). */
const URL_DEFAULTS = { onlineAs: DEFAULT_ONLINE_AS };

// El interruptor de los pedidos en línea se guarda en la dirección (useQueryFilters lee
// useSearchParams, que pide un Suspense).
export default function VentasSucursalPage() {
  return (
    <Suspense>
      <VentasSucursalContent />
    </Suspense>
  );
}

function VentasSucursalContent() {
  const { data: periods, isLoading: periodsLoading } = usePeriods();
  const { data: currentPeriod } = useCurrentPeriod();
  const { get: getUrlParam, setParams: setUrlParams } = useQueryFilters(URL_DEFAULTS);

  // Selected period ID
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');

  // Applied state (what triggers the query)
  const [appliedStart, setAppliedStart] = useState('');
  const [appliedEnd, setAppliedEnd] = useState('');

  // Filtro por día / rango de fechas (día local de cada sucursal). Por
  // defecto hoy, que es lo que Contabilidad baja cada mañana.
  const [mode, setMode] = useState<FilterMode>('period');
  const [dateFrom, setDateFrom] = useState(() => daysAgo(0));
  const [dateTo, setDateTo] = useState(() => daysAgo(0));
  const [downloadingXlsx, setDownloadingXlsx] = useState(false);
  const [downloadingDailyXlsx, setDownloadingDailyXlsx] = useState(false);
  const [downloadingSummaryXlsx, setDownloadingSummaryXlsx] = useState(false);
  // Países de las sucursales a incluir (23-nov-2026). Vacío = todos. Aplica al instante a la pantalla,
  // al CSV y a los tres Excel: así un archivo nunca sale con un filtro distinto al que se ve.
  const [countries, setCountries] = useState<string[]>([]);
  const countriesParam = salesCountriesParam(countries);
  const countriesLabel = salesCountriesLabel(countries);
  // CEDIS / CEDEAS (29-nov-2026): las sucursales propias depositan día con día y en los CEDEAS el
  // dinero no llega al momento. Igual que el país, aplica al instante a la pantalla, al CSV y a los Excel.
  const [branchKind, setBranchKind] = useState<BranchKindValue>('all');
  const branchKindApi = branchKindParam(branchKind);
  // Pedidos en línea: lo normal es que cada pedido pagado sume en la sucursal que lo surte o entrega,
  // igual que en su corte de caja (Contabilidad, 10-dic-2026); «como tienda aparte» los saca a una
  // tienda en línea por país y deja cada sucursal solo con su caja (4-dic-2026). Se guarda en la
  // dirección (?onlineAs=store) y aplica al instante a la pantalla, al CSV y a los tres Excel.
  const onlineAs = parseOnlineAs(getUrlParam('onlineAs'));
  const onlineAsApi = onlineAsParam(onlineAs);
  const setOnlineAs = useCallback((mode: OnlineAs) => setUrlParams({ onlineAs: mode }), [setUrlParams]);
  // Tiendas en línea abiertas en la tabla (se ve cuánto entrega cada sucursal).
  const [openStores, setOpenStores] = useState<ReadonlySet<string>>(() => new Set());
  const toggleStore = useCallback((storeId: string) => {
    setOpenStores((prev) => {
      const next = new Set(prev);
      if (next.has(storeId)) next.delete(storeId);
      else next.add(storeId);
      return next;
    });
  }, []);

  // Auto-select current period once loaded
  useEffect(() => {
    if (currentPeriod && !selectedPeriodId) {
      setSelectedPeriodId(currentPeriod.id);
      setAppliedStart(toDateOnly(currentPeriod.startDate));
      setAppliedEnd(toDateOnly(currentPeriod.endDate));
    }
  }, [currentPeriod, selectedPeriodId]);

  const selectedPeriod = useMemo<MlmPeriod | undefined>(
    () => periods?.find((p) => p.id === selectedPeriodId),
    [periods, selectedPeriodId],
  );

  const { data, isLoading, error, isFetching } = useSalesByBranch({
    startDate: appliedStart,
    endDate: appliedEnd,
    countries: countriesParam,
    branchKind: branchKindApi,
    onlineAs: onlineAsApi,
  });
  // Los textos describen lo que el API respondió (el anterior no conoce la tienda en línea).
  const shownAs = servedOnlineAs(data);
  const storeView = shownAs === 'store';
  const filtered = countries.length > 0 || branchKind !== 'all';

  const applyDates = useCallback((from: string, to: string) => {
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
    setAppliedStart(from);
    setAppliedEnd(to);
  }, []);

  const handleApply = useCallback(() => {
    if (mode === 'dates') {
      applyDates(dateFrom, dateTo);
      return;
    }
    if (!selectedPeriod) {
      toast.error('Selecciona un periodo');
      return;
    }
    setAppliedStart(toDateOnly(selectedPeriod.startDate));
    setAppliedEnd(toDateOnly(selectedPeriod.endDate));
  }, [mode, dateFrom, dateTo, applyDates, selectedPeriod]);

  // Excel con la estructura del sistema anterior (lo arma el API con el
  // mismo rango aplicado: un día o varios, día local de cada sucursal).
  const handleDownloadLegacyXlsx = async () => {
    if (!appliedStart || !appliedEnd) {
      toast.error('Aplica un periodo o un rango de fechas');
      return;
    }
    setDownloadingXlsx(true);
    try {
      await reportsService.downloadSalesByBranchLegacyXlsx({
        startDate: appliedStart,
        endDate: appliedEnd,
        countries: countriesParam,
        branchKind: branchKindApi,
        onlineAs: onlineAsApi,
      });
      toast.success('Excel generado');
    } catch {
      toast.error('No se pudo generar el Excel');
    } finally {
      setDownloadingXlsx(false);
    }
  };

  // Excel NUEVO con las ventas partidas por día (19-nov-2026): una columna por cada día del
  // rango aplicado. No sustituye al "formato anterior" ni al CSV.
  const dailyRangeDays =
    appliedStart && appliedEnd
      ? Math.round((Date.parse(appliedEnd) - Date.parse(appliedStart)) / 86_400_000) + 1
      : 0;
  const handleDownloadDailyXlsx = async () => {
    if (!appliedStart || !appliedEnd) {
      toast.error('Aplica un periodo o un rango de fechas');
      return;
    }
    if (dailyRangeDays > DAILY_XLSX_MAX_DAYS) {
      toast.error(`El Excel por día acepta hasta ${DAILY_XLSX_MAX_DAYS} días; acorta el rango`);
      return;
    }
    setDownloadingDailyXlsx(true);
    try {
      await reportsService.downloadSalesByBranchDailyXlsx({
        startDate: appliedStart,
        endDate: appliedEnd,
        countries: countriesParam,
        branchKind: branchKindApi,
        onlineAs: onlineAsApi,
      });
      toast.success('Excel por día generado');
    } catch {
      toast.error('No se pudo generar el Excel por día');
    } finally {
      setDownloadingDailyXlsx(false);
    }
  };

  // Excel con SOLO el resumen por día (21-nov-2026, Dirección: "las ventas por día, solamente el
  // resumen por día"): un renglón por día del rango aplicado, sin el desglose por sucursal.
  const handleDownloadSummaryXlsx = async () => {
    if (!appliedStart || !appliedEnd) {
      toast.error('Aplica un periodo o un rango de fechas');
      return;
    }
    setDownloadingSummaryXlsx(true);
    try {
      await reportsService.downloadSalesDailySummaryXlsx({
        startDate: appliedStart,
        endDate: appliedEnd,
        countries: countriesParam,
        branchKind: branchKindApi,
        onlineAs: onlineAsApi,
      });
      toast.success('Resumen por día generado');
    } catch {
      toast.error('No se pudo generar el resumen por día');
    } finally {
      setDownloadingSummaryXlsx(false);
    }
  };

  const totals = useMemo(() => {
    if (!data?.branches) return { totalMxn: 0, totalUsd: 0, totalCop: 0, totalGtq: 0, orderCount: 0, onlineCount: 0 };
    return data.branches.reduce(
      (acc, b) => ({
        totalMxn: acc.totalMxn + (b.totalMxn ?? 0),
        totalUsd: acc.totalUsd + (b.totalUsd ?? 0),
        totalCop: acc.totalCop + (b.totalCop ?? 0),
        totalGtq: acc.totalGtq + (b.totalGtq ?? 0),
        orderCount: acc.orderCount + b.orderCount,
        onlineCount: acc.onlineCount + (b.onlineCount ?? 0),
      }),
      { totalMxn: 0, totalUsd: 0, totalCop: 0, totalGtq: 0, orderCount: 0, onlineCount: 0 }
    );
  }, [data]);

  const totalsByKey: Record<CurrencyCode, number> = {
    MXN: totals.totalMxn,
    USD: totals.totalUsd,
    COP: totals.totalCop,
    GTQ: totals.totalGtq,
  };

  // Venta en caja y pedidos en línea del pie, por moneda (no se suman pesos con dólares).
  const channelTotals = useMemo(() => channelSplitByCurrency(data?.branches ?? []), [data]);

  // Bloques de la tabla: primero CEDIS, luego CEDEAS y, con la tienda en línea aparte, al final las
  // tiendas; cada uno con su subtotal. Si el API todavía no manda el tipo de cada sucursal (`kinds`),
  // la tabla sale corrida como antes.
  const showBlocks = Array.isArray(data?.kinds);
  const branchGroups = useMemo(
    () =>
      groupBranchesByBlock(data?.branches ?? []).map((group) => ({
        ...group,
        byCurrency: Object.fromEntries(
          CURRENCY_CONFIG.map((c) => [
            c.key,
            group.branches.reduce(
              (sum, b) => sum + getCurrencyTotal(b as unknown as Record<string, unknown>, c.key),
              0,
            ),
          ]),
        ) as Record<CurrencyCode, number>,
        channel: channelSplitByCurrency(group.branches),
        orderCount: group.branches.reduce((sum, b) => sum + b.orderCount, 0),
        onlineCount: group.branches.reduce((sum, b) => sum + (b.onlineCount ?? 0), 0),
      })),
    [data],
  );
  const kindCards = useMemo(() => (data?.kinds ?? []).filter((k) => k.branches > 0), [data]);

  const handleExportCSV = () => {
    if (!data?.branches?.length) {
      toast.error('No hay datos para exportar');
      return;
    }

    const periodLabel = `${formatDateDisplay(appliedStart)} - ${formatDateDisplay(appliedEnd)}`;
    const headers = [
      'Sucursal',
      ...CURRENCY_CONFIG.map((c) => `Total ${c.key}`),
      'Venta en caja (moneda de la sucursal)',
      'Pedidos en línea, incluidos en el total (moneda de la sucursal)',
      'Pedidos en línea',
      'Ventas/Documentos',
      'Período',
      // Al final, para no mover las columnas de siempre.
      'Tipo de sucursal',
      'Clave',
    ];
    // Primero CEDIS, luego CEDEAS y al final la tienda en línea, cada bloque con su subtotal (igual
    // que la pantalla).
    const rows: string[][] = [];
    for (const group of branchGroups) {
      for (const b of group.branches) {
        rows.push([
          b.branchName,
          ...CURRENCY_CONFIG.map((c) => getCurrencyTotal(b as unknown as Record<string, unknown>, c.key).toFixed(2)),
          branchChannelSplit(b).register.toFixed(2),
          (b.onlineTotal ?? 0).toFixed(2),
          (b.onlineCount ?? 0).toString(),
          b.orderCount.toString(),
          periodLabel,
          showBlocks ? SALES_BLOCK_ROW_LABEL[salesBlockOf(b)] : '',
          b.branchCode ?? '',
        ]);
      }
      if (showBlocks) {
        rows.push([
          `SUBTOTAL ${group.label}`,
          ...CURRENCY_CONFIG.map((c) => group.byCurrency[c.key].toFixed(2)),
          '',
          '',
          group.onlineCount.toString(),
          group.orderCount.toString(),
          periodLabel,
          group.label,
          '',
        ]);
      }
    }
    rows.push([
      'TOTAL',
      ...CURRENCY_CONFIG.map((c) => totalsByKey[c.key].toFixed(2)),
      '',
      '',
      totals.onlineCount.toString(),
      totals.orderCount.toString(),
      periodLabel,
      '',
      '',
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ventas_sucursal_${appliedStart}_${appliedEnd}${salesCountrySuffix(countriesParam)}${branchKindSuffix(branchKind)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Reporte exportado exitosamente');
  };

  const hasData = !!data?.branches?.length;
  const appliedPeriod = periods?.find((p) => p.startDate === appliedStart && p.endDate === appliedEnd);
  const periodLabel = appliedPeriod
    ? `${appliedPeriod.name} (${formatDateDisplay(appliedStart)} - ${formatDateDisplay(appliedEnd)})`
    : appliedStart === appliedEnd
      ? formatDateDisplay(appliedStart)
      : `${formatDateDisplay(appliedStart)} - ${formatDateDisplay(appliedEnd)}`;

  return (
    <div className="space-y-6 px-4 sm:px-6 lg:px-8 pb-8">
      {/* Header with gradient */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#3E667D] to-[#2f5165] px-6 py-6 shadow-lg">
        <div className="absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/5" />
        <div className="absolute -right-4 bottom-0 h-24 w-24 rounded-full bg-white/5" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Ventas por Sucursal</h1>
            <p className="text-sm text-white/70 mt-1">
              {onlineAs === 'store'
                ? 'Ventas del POS de cada sucursal y, aparte, los pedidos pagados de la tienda en línea como una sucursal por país, con desglose por moneda'
                : 'Ventas del POS + pedidos de la tienda en línea pagados que tiene asignados cada sucursal (como el sistema anterior), con desglose por moneda'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Botones nuevos, a la izquierda: los dos de siempre conservan su lugar. */}
            <button
              onClick={handleDownloadSummaryXlsx}
              disabled={!appliedStart || !appliedEnd || isFetching || downloadingSummaryXlsx}
              title="Solo el resumen: un renglón por cada día del rango aplicado con la venta total de ese día (una columna por moneda y el total en pesos), sin el desglose por sucursal."
              className="inline-flex items-center gap-2 rounded-lg bg-white text-[#2f5165] px-4 py-2.5 text-sm font-semibold shadow-sm hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {downloadingSummaryXlsx ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#2f5165] border-t-transparent" />
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h16.5m-16.5 3.75h16.5M3.75 19.5h16.5M5.625 4.5h12.75a1.875 1.875 0 0 1 0 3.75H5.625a1.875 1.875 0 0 1 0-3.75Z" />
                </svg>
              )}
              Resumen por día
            </button>
            <button
              onClick={handleDownloadDailyXlsx}
              disabled={!appliedStart || !appliedEnd || isFetching || downloadingDailyXlsx}
              title={`Las mismas ventas, partidas por día: una fila por sucursal${onlineAs === 'store' ? ' y por tienda en línea' : ''} y una columna por cada día del rango aplicado, con totales por moneda. Trae una hoja de detalle por día con venta en caja y pedidos en línea.`}
              className="inline-flex items-center gap-2 rounded-lg bg-white text-[#2f5165] px-4 py-2.5 text-sm font-semibold shadow-sm hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {downloadingDailyXlsx ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#2f5165] border-t-transparent" />
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                </svg>
              )}
              Excel por día
            </button>
            <button
              onClick={handleDownloadLegacyXlsx}
              disabled={!appliedStart || !appliedEnd || isFetching || downloadingXlsx}
              title={`Una fila por sucursal${onlineAs === 'store' ? ' y, al final, una por tienda en línea' : ''}: SUCURSAL | TOTAL NETO | IVA | TOTAL MX | TOTAL DLL | PERIÓDO (estructura del sistema anterior) y, a la derecha, VENTA EN CAJA | PEDIDOS EN LÍNEA. Trae una hoja con el folio de cada pedido en línea${onlineAs === 'store' ? ' y la sucursal que lo entrega' : ''}.`}
              className="inline-flex items-center gap-2 rounded-lg bg-white text-[#2f5165] px-4 py-2.5 text-sm font-semibold shadow-sm hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              {downloadingXlsx ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#2f5165] border-t-transparent" />
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                </svg>
              )}
              Excel (formato anterior)
            </button>
            <button
              onClick={handleExportCSV}
              disabled={!hasData}
              className="inline-flex items-center gap-2 rounded-lg bg-white/15 backdrop-blur-sm border border-white/20 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Exportar CSV
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 text-[#3E667D]">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" />
          </svg>
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Filtros de búsqueda</h2>
        </div>
        <div className="mb-4 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1 text-xs font-medium" role="tablist" aria-label="Tipo de filtro">
          {(
            [
              { key: 'period', label: 'Periodo de negocio' },
              { key: 'dates', label: 'Por día / rango de fechas' },
            ] as { key: FilterMode; label: string }[]
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={mode === opt.key}
              onClick={() => setMode(opt.key)}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                mode === opt.key
                  ? 'bg-white text-[#3E667D] shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-4 items-end">
          {mode === 'period' ? (
            <>
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Periodo</label>
                <SearchableSelect
                  options={(periods ?? []).map((p) => ({
                    value: p.id,
                    label: `${p.name} (${formatDateDisplay(toDateOnly(p.startDate))} - ${formatDateDisplay(toDateOnly(p.endDate))})${p.isCurrent ? ' — Actual' : ''}`,
                  }))}
                  value={selectedPeriodId}
                  onChange={setSelectedPeriodId}
                  showAllOption={false}
                  placeholder={periodsLoading ? 'Cargando...' : 'Selecciona un periodo'}
                  disabled={periodsLoading}
                />
              </div>
              {selectedPeriod && (
                <div className="flex items-center gap-3 text-xs text-gray-500 pb-1">
                  <span>Inicio: <strong className="text-gray-700">{formatDateDisplay(toDateOnly(selectedPeriod.startDate))}</strong></span>
                  <span>Fin: <strong className="text-gray-700">{formatDateDisplay(toDateOnly(selectedPeriod.endDate))}</strong></span>
                  {selectedPeriod.isCurrent && (
                    <span className="inline-flex items-center rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 ring-1 ring-inset ring-green-600/20">
                      Periodo actual
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label htmlFor="ventas-sucursal-de" className="block text-xs font-medium text-gray-500 mb-1.5">De</label>
                <Input
                  id="ventas-sucursal-de"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-auto"
                />
              </div>
              <div>
                <label htmlFor="ventas-sucursal-hasta" className="block text-xs font-medium text-gray-500 mb-1.5">Hasta</label>
                <Input
                  id="ventas-sucursal-hasta"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-auto"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => applyDates(daysAgo(0), daysAgo(0))}
                  className="rounded-md border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => applyDates(daysAgo(1), daysAgo(1))}
                  className="rounded-md border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
                >
                  Ayer
                </button>
                <span className="text-xs text-gray-400">Día local de cada sucursal</span>
              </div>
            </>
          )}
          <button
            onClick={handleApply}
            disabled={isFetching || (mode === 'period' ? !selectedPeriodId : !dateFrom || !dateTo)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#3E667D] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#2f5165] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all whitespace-nowrap"
          >
            {isFetching ? (
              <>
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Cargando...
              </>
            ) : (
              <>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                </svg>
                Aplicar
              </>
            )}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4" role="group" aria-label="País de la sucursal">
          <span className="mr-1 text-xs font-medium text-gray-500">País de la sucursal</span>
          <button
            type="button"
            aria-pressed={countries.length === 0}
            onClick={() => setCountries([])}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              countries.length === 0
                ? 'border-[#3E667D] bg-[#3E667D] text-white'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            Todos
          </button>
          {SALES_COUNTRIES.map((c) => {
            const picked = countries.includes(c.code);
            return (
              <button
                key={c.code}
                type="button"
                aria-pressed={picked}
                onClick={() => setCountries((prev) => toggleSalesCountry(prev, c.code))}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  picked
                    ? 'border-[#3E667D] bg-[#3E667D] text-white'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                {c.label}
              </button>
            );
          })}
          <span className="text-xs text-gray-400">
            {countries.length === 0
              ? 'Puedes marcar uno o varios. Aplica a la pantalla, al CSV y a los Excel.'
              : `Solo sucursales de ${countriesLabel}: así salen la pantalla, el CSV y los Excel.`}
          </span>
        </div>
        <BranchKindFilter
          value={branchKind}
          onChange={setBranchKind}
          className="mt-3 flex flex-wrap items-center gap-2"
        />
        <OnlineAsFilter value={onlineAs} onChange={setOnlineAs} className="mt-3 flex flex-wrap items-center gap-2" />
      </div>

      {/* CEDIS, CEDEAS y la tienda en línea por separado: cuánto vendió cada uno y cuánto pasó por caja. */}
      {data && kindCards.length > 0 && (
        <div
          className={`grid grid-cols-1 gap-4 ${
            kindCards.length > 2 ? 'md:grid-cols-3' : kindCards.length > 1 ? 'md:grid-cols-2' : ''
          }`}
        >
          {kindCards.map((kind) => (
            <div key={kind.kind} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-sm font-bold uppercase tracking-wide text-[#3E667D]">
                  {SALES_BLOCK_LABEL[kind.kind] ?? kind.label}
                </p>
                <p className="text-xs text-gray-400">
                  {salesBlockCount(kind.kind, kind.branches)} · {kind.orderCount.toLocaleString()}{' '}
                  {kind.kind === 'online' ? (kind.orderCount === 1 ? 'pedido' : 'pedidos') : 'ventas/documentos'}
                </p>
              </div>
              <p className="mt-0.5 text-xs text-gray-500">{SALES_BLOCK_DESCRIPTION[kind.kind]}</p>
              <div className="mt-3 text-xl font-bold text-gray-900 tabular-nums">
                {kindAmounts(kind, 'total').map((amount, i) => (
                  <p key={i}>{amount}</p>
                ))}
              </div>
              <p className="text-[11px] leading-tight text-gray-400">
                {kind.totalMxn !== null
                  ? kind.byCurrency.length > 1
                    ? `En pesos con la tasa del periodo${data.fx ? ` ${data.fx.periodName}` : ''}: ${kind.byCurrency
                        .map((c) => formatCurrency(c.total, branchCurrency(c.currencyCode)) + ' ' + c.currencyCode)
                        .join(' · ')}`
                    : 'Total del rango'
                  : 'El rango no corresponde a un periodo: cada moneda por separado'}
                {kind.missing.length > 0 && ` · sin tasa: ${kind.missing.join(', ')}`}
              </p>
              {kind.kind === 'online' ? (
                // La tienda en línea: todo son pedidos, nada pasa por una caja.
                <p className="mt-3 border-t border-gray-100 pt-3 text-xs leading-relaxed text-gray-500">
                  Todo lo cobra la tienda (tarjeta u OXXO); nada pasa por la caja de una sucursal. Abre el
                  renglón de cada tienda en la tabla para ver cuánto entrega cada sucursal
                  {filtered ? '. Con el filtro puesto, solo los pedidos que entregan esas sucursales' : ''}.
                </p>
              ) : (
                <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-gray-100 pt-3 text-xs">
                  <div>
                    <dt className="text-gray-400">Venta en caja</dt>
                    <dd className="mt-0.5 font-semibold text-gray-800 tabular-nums">
                      {kindAmounts(kind, 'posTotal').map((amount, i) => (
                        <p key={i}>{amount}</p>
                      ))}
                    </dd>
                    <dd className="mt-0.5 text-[11px] leading-tight text-gray-400">
                      {kind.kind === 'cedea' ? 'La cobra el CEDEA: no llega al momento' : 'Se deposita día con día'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-400">Pedidos en línea</dt>
                    {storeView && kind.onlineCount === 0 ? (
                      <dd className="mt-0.5 text-[11px] leading-tight text-gray-400">
                        Van aparte, en la tienda en línea de su país
                      </dd>
                    ) : (
                      <>
                        <dd className="mt-0.5 font-semibold text-gray-800 tabular-nums">
                          {kindAmounts(kind, 'onlineTotal').map((amount, i) => (
                            <p key={i}>{amount}</p>
                          ))}
                        </dd>
                        <dd className="mt-0.5 text-[11px] leading-tight text-gray-400">
                          {kind.onlineCount.toLocaleString()} {kind.onlineCount === 1 ? 'pedido' : 'pedidos'} · los
                          cobra la tienda (tarjeta u OXXO)
                        </dd>
                      </>
                    )}
                  </div>
                </dl>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Summary Cards */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {CURRENCY_CONFIG.map((c) => {
            // Tasa congelada del periodo y equivalente en pesos (data.fx), sutil
            // debajo del monto de cada moneda extranjera.
            const fxRow = c.key === 'MXN' ? null : data.fx?.byCurrency.find((f) => f.currencyCode === c.key) ?? null;
            return (
              <div
                key={c.key}
                className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-lg">{c.flag}</span>
                  <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">{c.label}</p>
                </div>
                <p className="text-lg font-bold text-gray-900">{formatCurrency(totalsByKey[c.key], c.key)}</p>
                {c.key !== 'MXN' && data.fx && (
                  <p className="mt-1 text-[11px] leading-tight text-gray-400">
                    {fxRow?.rateToMxn && fxRow.totalMxn != null
                      ? `1 ${c.key} = ${formatRate(fxRow.rateToMxn)} MXN · ${formatCurrency(fxRow.totalMxn, 'MXN')}`
                      : totalsByKey[c.key] > 0
                        ? 'Sin tipo de cambio en el periodo'
                        : 'Sin ventas en esta moneda'}
                  </p>
                )}
              </div>
            );
          })}
          <div className="rounded-xl border border-[#3E667D]/30 bg-[#3E667D] p-4 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-lg">🌎</span>
              <p className="text-xs font-medium text-white/70 uppercase tracking-wide">
                Total consolidado (MXN)
              </p>
            </div>
            <p
              className="text-lg font-bold text-white"
              title={
                data.fx
                  ? `Convertido con la tasa congelada del periodo ${data.fx.periodName}`
                  : 'El rango no corresponde a un periodo; sin conversión'
              }
            >
              {data.fx ? formatCurrency(data.fx.totalMxn, 'MXN') : '—'}
            </p>
            <p className="text-xs text-white/70 mt-1">
              {totals.orderCount.toLocaleString()} ventas/documentos
              {data.fx && data.fx.missing.length > 0 && (
                <span className="ml-2 inline-flex items-center rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                  sin tasa: {data.fx.missing.join(', ')}
                </span>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        {isLoading || isFetching ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-gray-200 border-t-[#3E667D]" />
            <span className="text-sm text-gray-400">Generando reporte...</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 text-red-400">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
              </svg>
            </div>
            <p className="text-sm text-red-500 font-medium">Error al cargar el reporte</p>
            <button
              onClick={handleApply}
              className="text-xs text-[#3E667D] hover:underline"
            >
              Reintentar
            </button>
          </div>
        ) : !hasData ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 text-gray-300">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 9.776c.112-.017.227-.026.344-.026h15.812c.117 0 .232.009.344.026m-16.5 0a2.25 2.25 0 0 0-1.883 2.542l.857 6a2.25 2.25 0 0 0 2.227 1.932H19.05a2.25 2.25 0 0 0 2.227-1.932l.857-6a2.25 2.25 0 0 0-1.883-2.542m-16.5 0V6A2.25 2.25 0 0 1 6 3.75h3.879a1.5 1.5 0 0 1 1.06.44l2.122 2.12a1.5 1.5 0 0 0 1.06.44H18A2.25 2.25 0 0 1 20.25 9v.776" />
              </svg>
            </div>
            <p className="text-sm text-gray-400">No se encontraron ventas en el período seleccionado</p>
            <p className="text-xs text-gray-300">Intenta con un rango de fechas diferente</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {/* Cómo leer el total: con la tienda en línea aparte (4-dic-2026) o, lo normal, con los pedidos
                pagados dentro de cada sucursal: el mismo total que su corte de caja (Contabilidad,
                14-nov y 10-dic-2026). */}
            {storeView ? (
              <p className="border-b border-gray-100 bg-secondary/30 px-4 py-3 text-xs leading-relaxed text-gray-600">
                <span className="font-semibold text-gray-700">Cómo leer el total:</span> cada sucursal trae{' '}
                <span className="font-semibold text-gray-700">solo lo que cobró en su caja</span>: es el «Cobrado en
                caja» de su corte, no el «Total del corte», que también suma sus pedidos en línea. Esos pedidos
                van aparte, en «Tienda en línea»: un renglón
                por país (México y Frontera juntos) con todos los pedidos pagados, también los que se recogen en
                una sucursal. Se pagan en la tienda (tarjeta u OXXO), no en la caja, y cada pedido cuenta el día
                en que se pagó, el mismo de su factura. Al abrir el renglón de una tienda se ve cuánto surte o
                entrega cada sucursal; en su «Ver corte» cada pedido aparece con su folio. El total del reporte
                es el mismo que con los pedidos dentro de cada sucursal.
                {filtered &&
                  ' Con el filtro de país o de tipo de sucursal, la tienda trae solo los pedidos que entregan esas sucursales.'}
              </p>
            ) : (
              <p className="border-b border-gray-100 bg-secondary/30 px-4 py-3 text-xs leading-relaxed text-gray-600">
                <span className="font-semibold text-gray-700">Cómo leer el total:</span> el total de cada sucursal
                es lo que cobró en su caja <span className="font-semibold text-gray-700">más</span> los pedidos
                pagados de la tienda en línea que surte o entrega: el mismo «Total del corte» de su corte de caja.
                Esos pedidos se pagan en la tienda (tarjeta u OXXO, por Stripe), no en la caja; lo que sí pasó por
                la caja es la columna «Venta en caja». Solo cuentan los pedidos con el pago completado: los
                pendientes de pago y los cancelados no. Cada pedido cuenta el día en que se pagó, el mismo de su
                factura (una ficha de OXXO pagada después cuenta el día del pago). En «Ver corte» cada pedido
                aparece con su folio.
              </p>
            )}
            <Table className="min-w-full">
              <TableHeader>
                <TableRow className="border-b border-gray-200 bg-gray-50 hover:bg-gray-50">
                  <TableHead className="px-4 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    Sucursal
                  </TableHead>
                  {CURRENCY_CONFIG.map((c) => (
                    <TableHead key={c.key} className="px-4 py-3.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">
                      {c.flag} {c.key}
                    </TableHead>
                  ))}
                  <TableHead
                    className="px-4 py-3.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider"
                    title="Lo que la sucursal cobró en su caja (ventas del POS): el total menos los pedidos en línea"
                  >
                    Venta en caja
                  </TableHead>
                  <TableHead
                    className="px-4 py-3.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider"
                    title={
                      storeView
                        ? 'Pedidos de la tienda en línea pagados. Van en el renglón de la tienda en línea de su país; se cobraron en línea, no en la caja'
                        : 'Pedidos de la tienda en línea pagados que la sucursal surte o entrega. Ya están incluidos en el total; se cobraron en línea, no en la caja'
                    }
                  >
                    Pedidos en línea
                  </TableHead>
                  <TableHead className="px-4 py-3.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    Ventas/Documentos
                  </TableHead>
                  <TableHead className="px-4 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    Período
                  </TableHead>
                  <TableHead className="px-4 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    Corte
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {branchGroups.map((group) => (
                  <Fragment key={group.kind}>
                    {showBlocks && (
                      <TableRow className="border-y border-[#3E667D]/15 bg-[#3E667D]/[0.07] hover:bg-[#3E667D]/[0.07]">
                        <TableCell colSpan={TABLE_COLUMNS} className="px-4 py-2.5 text-sm font-bold text-[#3E667D]">
                          {group.label}
                          <span className="ml-2 text-xs font-normal text-gray-500">
                            {salesBlockCount(group.kind, group.branches.length)} · {group.description}
                          </span>
                        </TableCell>
                      </TableRow>
                    )}
                    {group.branches.map((branch, idx) => {
                      const isStore = salesBlockOf(branch) === 'online';
                      const deliveries = branch.deliveredBy ?? [];
                      const storeOpen = isStore && openStores.has(branch.branchId);
                      return (
                  <Fragment key={branch.branchId}>
                  <TableRow
                    className={`border-b border-gray-100 transition-colors hover:bg-[#3E667D]/[0.03] ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}`}
                  >
                    <TableCell className="px-4 py-3.5 text-sm font-medium text-gray-900 whitespace-nowrap">
                      {isStore && deliveries.length > 0 ? (
                        // La tienda en línea se abre para ver cuánto surte o entrega cada sucursal.
                        <button
                          type="button"
                          onClick={() => toggleStore(branch.branchId)}
                          aria-expanded={storeOpen}
                          title={storeOpen ? 'Ocultar las sucursales que entregan' : 'Ver cuánto entrega cada sucursal'}
                          className="inline-flex items-center gap-2 text-left hover:text-[#3E667D]"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={2}
                            stroke="currentColor"
                            className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${storeOpen ? 'rotate-90' : ''}`}
                            aria-hidden="true"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                          </svg>
                          {branch.branchCode && (
                            <span className="font-mono text-xs font-normal text-gray-400">{branch.branchCode}</span>
                          )}
                          {branch.branchName}
                          <span className="text-xs font-normal text-gray-400">
                            {deliveries.length === 1
                              ? 'la entrega 1 sucursal'
                              : `la entregan ${deliveries.length.toLocaleString()} sucursales`}
                          </span>
                        </button>
                      ) : (
                        <>
                          {branch.branchCode && (
                            <span className="mr-2 font-mono text-xs font-normal text-gray-400">{branch.branchCode}</span>
                          )}
                          {branch.branchName}
                        </>
                      )}
                    </TableCell>
                    {CURRENCY_CONFIG.map((c) => (
                      <TableCell key={c.key} className="px-4 py-3.5 text-sm text-right text-gray-600 whitespace-nowrap tabular-nums">
                        {formatCurrency(getCurrencyTotal(branch as unknown as Record<string, unknown>, c.key), c.key)}
                      </TableCell>
                    ))}
                    <TableCell className="px-4 py-3.5 text-sm text-right text-gray-600 whitespace-nowrap tabular-nums">
                      {isStore ? (
                        // La tienda en línea no tiene caja.
                        <span className="text-gray-300">—</span>
                      ) : (
                        formatCurrency(branchChannelSplit(branch).register, branchCurrency(branch.currencyCode))
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3.5 text-sm text-right text-gray-600 whitespace-nowrap tabular-nums">
                      {branch.onlineCount ? (
                        <>
                          {formatCurrency(branch.onlineTotal ?? 0, branchCurrency(branch.currencyCode))}
                          <span className="ml-1.5 text-xs text-gray-400">
                            ({branch.onlineCount} {branch.onlineCount === 1 ? 'pedido' : 'pedidos'})
                          </span>
                        </>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3.5 text-sm text-right text-gray-600 whitespace-nowrap tabular-nums">
                      {branch.orderCount.toLocaleString()}
                    </TableCell>
                    <TableCell className="px-4 py-3.5 text-xs text-center text-gray-400 whitespace-nowrap">
                      {periodLabel}
                    </TableCell>
                    {/* Corte de caja de esa sucursal con el mismo rango (Contabilidad, 20-oct-2026). La
                        tienda en línea no tiene caja: sus pedidos salen en el corte de quien los entrega. */}
                    <TableCell className="px-4 py-3.5 text-center whitespace-nowrap">
                      {isStore ? (
                        <span className="text-gray-300" title="La tienda en línea no tiene caja: cada pedido sale en el corte de la sucursal que lo entrega">
                          —
                        </span>
                      ) : (
                        <Link
                          href={`/admin/reportes/corte-caja?branchId=${encodeURIComponent(branch.branchId)}&from=${appliedStart}&to=${appliedEnd}`}
                          className="text-xs font-medium text-[#3E667D] underline-offset-2 hover:underline"
                          title="Abrir el corte de caja de esta sucursal con el mismo rango"
                        >
                          Ver corte
                        </Link>
                      )}
                    </TableCell>
                  </TableRow>
                  {storeOpen && (
                    <TableRow className="border-b border-gray-100 bg-[#3E667D]/[0.03] hover:bg-[#3E667D]/[0.03]">
                      <TableCell colSpan={TABLE_COLUMNS} className="px-4 py-3">
                        <p className="mb-2 text-xs text-gray-500">
                          Sucursales que surten o entregan los pedidos de{' '}
                          <span className="font-semibold text-gray-700">{branch.branchName}</span>
                          {filtered ? ' (solo las del filtro)' : ''}. En su «Ver corte» cada pedido aparece con su
                          folio.
                        </p>
                        <table className="w-full max-w-3xl text-xs">
                          <thead>
                            <tr className="border-b border-gray-200 text-left text-[11px] uppercase tracking-wide text-gray-400">
                              <th scope="col" className="py-1.5 pr-3 font-semibold">Clave</th>
                              <th scope="col" className="py-1.5 pr-3 font-semibold">Sucursal</th>
                              <th scope="col" className="py-1.5 pr-3 font-semibold">Tipo</th>
                              <th scope="col" className="py-1.5 pr-3 text-right font-semibold">Pedidos</th>
                              <th scope="col" className="py-1.5 pr-3 text-right font-semibold">Importe</th>
                              <th scope="col" className="py-1.5 text-center font-semibold">Corte</th>
                            </tr>
                          </thead>
                          <tbody>
                            {deliveries.map((d) => (
                              <tr key={d.branchId} className="border-b border-gray-100 last:border-b-0">
                                <td className="py-1.5 pr-3 font-mono text-gray-500">{d.branchCode}</td>
                                <td className="py-1.5 pr-3 text-gray-800">{d.branchName}</td>
                                <td className="py-1.5 pr-3 text-gray-500">{SALES_BLOCK_ROW_LABEL[d.branchKind]}</td>
                                <td className="py-1.5 pr-3 text-right tabular-nums text-gray-700">
                                  {d.orderCount.toLocaleString()}
                                </td>
                                <td className="py-1.5 pr-3 text-right tabular-nums text-gray-700">
                                  {formatCurrency(d.total, branchCurrency(branch.currencyCode))}
                                </td>
                                <td className="py-1.5 text-center">
                                  <Link
                                    href={`/admin/reportes/corte-caja?branchId=${encodeURIComponent(d.branchId)}&from=${appliedStart}&to=${appliedEnd}`}
                                    className="font-medium text-[#3E667D] underline-offset-2 hover:underline"
                                    title="Abrir el corte de caja de esta sucursal con el mismo rango"
                                  >
                                    Ver corte
                                  </Link>
                                </td>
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
                    {showBlocks && (
                      <TableRow className="border-b-2 border-gray-200 bg-gray-50 hover:bg-gray-50">
                        <TableCell className="px-4 py-3 text-sm font-semibold text-gray-800 whitespace-nowrap">
                          Subtotal {SALES_BLOCK_LABEL[group.kind]}
                        </TableCell>
                        {CURRENCY_CONFIG.map((c) => (
                          <TableCell
                            key={c.key}
                            className="px-4 py-3 text-sm text-right font-semibold text-gray-800 whitespace-nowrap tabular-nums"
                          >
                            {formatCurrency(group.byCurrency[c.key], c.key)}
                          </TableCell>
                        ))}
                        {/* Caja y en línea por moneda: no se suman pesos con dólares. */}
                        <TableCell className="px-4 py-3 text-sm text-right font-semibold text-gray-800 whitespace-nowrap tabular-nums">
                          {group.kind === 'online' ? (
                            <span className="font-normal text-gray-300">—</span>
                          ) : group.channel.length > 0
                            ? group.channel.map((t) => (
                                <div key={t.currency}>
                                  {formatCurrency(t.register, branchCurrency(t.currency))}
                                  {group.channel.length > 1 && (
                                    <span className="ml-1 text-xs font-medium">{t.currency}</span>
                                  )}
                                </div>
                              ))
                            : '—'}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-sm text-right font-semibold text-gray-800 whitespace-nowrap tabular-nums">
                          {group.onlineCount ? (
                            group.channel
                              .filter((t) => t.onlineCount > 0)
                              .map((t) => (
                                <div key={t.currency}>
                                  {formatCurrency(t.online, branchCurrency(t.currency))}
                                  {group.channel.length > 1 && (
                                    <span className="ml-1 text-xs font-medium">{t.currency}</span>
                                  )}
                                  <span className="ml-1.5 text-xs font-medium text-gray-500">
                                    ({t.onlineCount.toLocaleString()} {t.onlineCount === 1 ? 'pedido' : 'pedidos'})
                                  </span>
                                </div>
                              ))
                          ) : (
                            <span className="font-normal text-gray-300">—</span>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-sm text-right font-semibold text-gray-800 tabular-nums">
                          {group.orderCount.toLocaleString()}
                        </TableCell>
                        <TableCell className="px-4 py-3" />
                        <TableCell className="px-4 py-3" />
                      </TableRow>
                    )}
                  </Fragment>
                ))}
              </TableBody>
              <TableFooter className="bg-transparent">
                <TableRow className="border-t-2 border-[#3E667D]/20 bg-[#3E667D]/[0.04] hover:bg-[#3E667D]/[0.04]">
                  <TableCell className="px-4 py-4 text-sm font-bold text-[#3E667D]">TOTAL</TableCell>
                  {CURRENCY_CONFIG.map((c) => (
                    <TableCell key={c.key} className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums">
                      {formatCurrency(totalsByKey[c.key], c.key)}
                    </TableCell>
                  ))}
                  {/* Caja y en línea por moneda: una línea por cada moneda con movimiento. */}
                  <TableCell className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums whitespace-nowrap">
                    {channelTotals.map((t) => (
                      <div key={t.currency}>
                        {formatCurrency(t.register, branchCurrency(t.currency))}
                        {channelTotals.length > 1 && <span className="ml-1 text-xs font-medium">{t.currency}</span>}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums whitespace-nowrap">
                    {totals.onlineCount ? (
                      channelTotals
                        .filter((t) => t.onlineCount > 0)
                        .map((t) => (
                          <div key={t.currency}>
                            {formatCurrency(t.online, branchCurrency(t.currency))}
                            {channelTotals.length > 1 && <span className="ml-1 text-xs font-medium">{t.currency}</span>}
                            <span className="ml-1.5 text-xs font-medium">
                              ({t.onlineCount.toLocaleString()} {t.onlineCount === 1 ? 'pedido' : 'pedidos'})
                            </span>
                          </div>
                        ))
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="px-4 py-4 text-sm text-right font-bold text-[#3E667D] tabular-nums">
                    {totals.orderCount.toLocaleString()}
                  </TableCell>
                  <TableCell className="px-4 py-4" />
                  <TableCell className="px-4 py-4" />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
