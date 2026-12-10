'use client';

// Materia Prima › Existencias: lo que hay de cada clave en el almacén elegido
// (suma de sus lotes), con las alertas de caducidad, lotes retenidos y mínimos.
// Clic en un renglón abre sus lotes.

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArchiveBoxIcon,
  ArrowDownTrayIcon,
  ArrowPathIcon,
  BanknotesIcon,
  BeakerIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  NoSymbolIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DataTable, DataTablePagination, type DataTableColumn } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDownloadRawStock, useRawStock } from '@/hooks/useRawMaterials';
import { daysBetween, formatMoney, rawErrorMessage } from '@/lib/raw-materials';
import type { RawMaterialKind, RawStockRow, StockFilter } from '@/types/raw-materials';
import {
  RAW_BASE,
  RawMaterialsScreen,
  type RawScreenContext,
} from '@/components/raw-materials/RawMaterialsScreen';
import { ExpiryBadge, ItemCell, KindBadge, Pill, Qty, StatTile } from '@/components/raw-materials/RawBits';
import { LotsPanel } from '@/components/raw-materials/LotsPanel';

const FILTER_OPTIONS: Array<{ value: StockFilter; label: string }> = [
  { value: 'with_stock', label: 'Con existencia' },
  { value: 'no_stock', label: 'Sin existencia' },
  { value: 'below_min', label: 'Bajo el mínimo' },
  { value: 'expired', label: 'Con lotes caducados' },
  { value: 'expiring', label: 'Con lotes por caducar' },
  { value: 'blocked', label: 'Con lotes retenidos' },
];

const formatNumber = (n: number) => n.toLocaleString('es-MX');

export default function MateriaPrimaExistenciasPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Materia prima"
        subtitle="Existencias por clave y por lote del almacén de materia prima"
        icon={BeakerIcon}
        actions={(ctx) => <HeaderActions ctx={ctx} />}
      >
        {(ctx) => <Existencias ctx={ctx} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function HeaderActions({ ctx }: { ctx: RawScreenContext }) {
  const download = useDownloadRawStock();

  const handleExport = async () => {
    try {
      await download.mutateAsync(ctx.warehouse.id);
      toast.success('Existencias por lote descargadas en Excel');
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo descargar el Excel'));
    }
  };

  return (
    <>
      <Button
        type="button"
        className="bg-white text-[#2f5165] hover:bg-white/90"
        onClick={handleExport}
        disabled={download.isPending}
      >
        {download.isPending ? (
          <ArrowPathIcon className="h-5 w-5 animate-spin" />
        ) : (
          <ArrowDownTrayIcon className="h-5 w-5" />
        )}
        Excel
      </Button>
      {ctx.can.move && (
        <Link href={`${RAW_BASE}/entradas/nuevo`}>
          <Button type="button" variant="secondary">
            <PlusIcon className="h-5 w-5" />
            Registrar entrada
          </Button>
        </Link>
      )}
    </>
  );
}

function Existencias({ ctx }: { ctx: RawScreenContext }) {
  const { warehouse, can } = ctx;
  const { get, getNumber, setParams } = useQueryFilters({
    filter: 'with_stock',
    kind: 'all',
    page: '1',
    limit: '50',
  });
  const filter = get('filter') as StockFilter;
  const kind = get('kind');
  const page = getNumber('page') || 1;
  const limit = getNumber('limit') || 50;

  const [searchInput, setSearchInput] = useState(get('search'));
  const search = useDebouncedValue(searchInput, 300);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const query = useMemo(
    () => ({
      warehouseId: warehouse.id,
      search: search.trim() || undefined,
      kind: kind !== 'all' ? (kind as RawMaterialKind) : undefined,
      filter,
      page,
      limit,
    }),
    [warehouse.id, search, kind, filter, page, limit],
  );
  const { data, isLoading, isFetching, error } = useRawStock(query);

  const summary = data?.summary;
  const today = data?.today ?? ctx.today;
  const currency = data?.currencyCode ?? warehouse.currencyCode;
  const setFilter = (next: StockFilter) => setParams({ filter: filter === next ? 'with_stock' : next, page: null });

  const columns: DataTableColumn<RawStockRow>[] = useMemo(
    () => [
      {
        key: 'item',
        header: 'Insumo',
        cellClassName: 'max-w-[380px]',
        render: (row) => (
          <div className="flex items-start gap-2">
            {expandedId === row.rawMaterialId ? (
              <ChevronDownIcon className="mt-1 h-4 w-4 shrink-0 text-gray-500" />
            ) : (
              <ChevronRightIcon className="mt-1 h-4 w-4 shrink-0 text-gray-400" />
            )}
            <ItemCell
              code={row.code}
              name={row.name}
              extra={
                <>
                  {row.belowMin && <Pill tone="warning">Bajo el mínimo</Pill>}
                  {!row.unitConfirmed && <Pill tone="notice">Unidad por confirmar</Pill>}
                  {!row.isActive && <Pill tone="muted">Inactivo</Pill>}
                </>
              }
            />
          </div>
        ),
      },
      {
        key: 'kind',
        header: 'Tipo',
        render: (row) => <KindBadge kind={row.kind} />,
      },
      {
        key: 'quantity',
        header: 'Existencia',
        headerClassName: 'text-right',
        cellClassName: 'text-right',
        render: (row) => <Qty value={row.quantity} unit={row.unit} muted={row.quantity === 0} />,
      },
      {
        key: 'usable',
        header: 'Utilizable',
        headerClassName: 'text-right',
        cellClassName: 'text-right',
        render: (row) =>
          row.usable === row.quantity ? (
            <span className="text-sm text-gray-400">Toda</span>
          ) : (
            <div className="flex flex-col items-end gap-0.5">
              <Qty value={row.usable} unit={row.unit} muted={row.usable === 0} />
              {row.expired > 0 && <Pill tone="danger">Caducado: {formatNumber(row.expired)} {row.unit}</Pill>}
              {row.blocked > 0 && <Pill tone="danger">Retenido: {formatNumber(row.blocked)} {row.unit}</Pill>}
            </div>
          ),
      },
      {
        key: 'lots',
        header: 'Lotes',
        headerClassName: 'text-center',
        cellClassName: 'text-center tabular-nums',
        render: (row) => (row.lots > 0 ? row.lots : <span className="text-gray-300">—</span>),
      },
      {
        key: 'nextExpiration',
        header: 'Próxima caducidad',
        render: (row) =>
          row.nextExpiration ? (
            <ExpiryBadge
              date={row.nextExpiration}
              status={row.nextExpirationStatus}
              days={daysBetween(today, row.nextExpiration)}
            />
          ) : (
            <span className="text-gray-300">—</span>
          ),
      },
      {
        key: 'min',
        header: 'Mínimo',
        headerClassName: 'text-right',
        cellClassName: 'text-right text-sm text-gray-600 tabular-nums',
        render: (row) =>
          row.minStock === null ? <span className="text-gray-300">—</span> : `${formatNumber(row.minStock)} ${row.unit}`,
      },
      {
        key: 'value',
        header: `Valor (${currency})`,
        headerClassName: 'text-right',
        cellClassName: 'text-right text-sm tabular-nums',
        render: (row) =>
          row.value === null ? (
            <span className="text-gray-300">{row.quantity > 0 ? 'Sin costo' : '—'}</span>
          ) : (
            <div className="flex flex-col items-end">
              <span className="text-gray-900">{formatMoney(row.value, currency).replace(` ${currency}`, '')}</span>
              {row.missingCost && <span className="text-xs text-amber-700">faltan costos</span>}
            </div>
          ),
      },
    ],
    [expandedId, today, currency],
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatTile
          label="Claves con existencia"
          value={summary ? formatNumber(summary.itemsWithStock) : '—'}
          hint={summary ? `${formatNumber(summary.lotsWithStock)} ${summary.lotsWithStock === 1 ? 'lote' : 'lotes'}` : undefined}
          icon={ArchiveBoxIcon}
          active={filter === 'with_stock'}
          onClick={() => setParams({ filter: 'with_stock', page: null })}
        />
        <StatTile
          label="Lotes caducados"
          value={summary ? formatNumber(summary.lotsExpired) : '—'}
          hint="No salen a producción"
          icon={NoSymbolIcon}
          tone={summary && summary.lotsExpired > 0 ? 'danger' : 'neutral'}
          active={filter === 'expired'}
          onClick={() => setFilter('expired')}
        />
        <StatTile
          label="Lotes por caducar"
          // «Por caducar» = dentro del plazo de aviso (90 días); los de 30 días o menos ya vienen contados ahí.
          value={summary ? formatNumber(summary.lotsExpiringWarn) : '—'}
          hint={
            summary
              ? `En ${summary.warnDays} días o menos · ${formatNumber(summary.lotsExpiringSoon)} en ${summary.soonDays} o menos`
              : undefined
          }
          icon={ClockIcon}
          tone={summary && summary.lotsExpiringSoon > 0 ? 'warning' : 'neutral'}
          active={filter === 'expiring'}
          onClick={() => setFilter('expiring')}
        />
        <StatTile
          label="Lotes retenidos"
          value={summary ? formatNumber(summary.lotsBlocked) : '—'}
          icon={LockClosedIcon}
          tone={summary && summary.lotsBlocked > 0 ? 'warning' : 'neutral'}
          active={filter === 'blocked'}
          onClick={() => setFilter('blocked')}
        />
        <StatTile
          label="Bajo el mínimo"
          value={summary ? formatNumber(summary.itemsBelowMin) : '—'}
          icon={ExclamationTriangleIcon}
          tone={summary && summary.itemsBelowMin > 0 ? 'warning' : 'neutral'}
          active={filter === 'below_min'}
          onClick={() => setFilter('below_min')}
        />
        <StatTile
          label="Valor del almacén"
          value={summary ? formatMoney(summary.value, currency).replace(` ${currency}`, '') : '—'}
          hint={
            summary
              ? summary.lotsWithoutCost > 0
                ? `${currency} · ${formatNumber(summary.lotsWithoutCost)} ${summary.lotsWithoutCost === 1 ? 'lote' : 'lotes'} sin costo`
                : currency
              : undefined
          }
          icon={BanknotesIcon}
        />
      </div>

      <Card className="py-0">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <Input
                type="search"
                aria-label="Buscar insumo"
                placeholder="Buscar por clave o nombre…"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setParams({ search: e.target.value, page: null });
                }}
                className="w-full pl-10"
              />
            </div>
            <SearchableSelect
              aria-label="Tipo de insumo"
              options={[
                { value: 'raw_material', label: 'Materia prima' },
                { value: 'packaging', label: 'Empaque y etiqueta' },
              ]}
              value={kind}
              onChange={(val) => setParams({ kind: val, page: null })}
              allLabel="Todos los tipos"
              allValue="all"
              className="lg:w-[210px]"
            />
            <SearchableSelect
              aria-label="Qué mostrar"
              options={FILTER_OPTIONS}
              value={filter}
              onChange={(val) => setParams({ filter: val, page: null })}
              allLabel="Todo el catálogo"
              allValue="all"
              className="lg:w-[230px]"
            />
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            {rawErrorMessage(error, 'No se pudieron cargar las existencias.')}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable<RawStockRow>
                columns={columns}
                data={data?.items ?? []}
                getRowKey={(row) => row.rawMaterialId}
                isLoading={isLoading}
                loadingRows={10}
                minWidthClassName="min-w-[1080px]"
                rowClassName="cursor-pointer border-b border-border transition-colors hover:bg-muted/50"
                onRowClick={(row) => setExpandedId((id) => (id === row.rawMaterialId ? null : row.rawMaterialId))}
                renderExpandedRow={(row) =>
                  expandedId === row.rawMaterialId ? (
                    <div className="bg-slate-50/70">
                      <LotsPanel
                        warehouseId={warehouse.id}
                        rawMaterialId={row.rawMaterialId}
                        currencyCode={currency}
                        canManage={can.manage}
                      />
                    </div>
                  ) : null
                }
                emptyState={<EmptyStock filter={filter} hasSearch={!!search.trim()} canMove={can.move} />}
              />
            </CardContent>
          </Card>

          <DataTablePagination
            currentPage={page}
            pageSize={limit}
            totalItems={data?.total ?? 0}
            isLoading={isLoading || isFetching}
            onPageChange={(p) => setParams({ page: String(p) })}
            onPageSizeChange={(size) => setParams({ limit: String(size), page: null })}
            pageSizeOptions={[25, 50, 100, 200]}
          />
        </>
      )}
    </div>
  );
}

function EmptyStock({ filter, hasSearch, canMove }: { filter: StockFilter; hasSearch: boolean; canMove: boolean }) {
  const nothingYet = filter === 'with_stock' && !hasSearch;
  return (
    <div className="px-6 py-12 text-center">
      <ArchiveBoxIcon className="mx-auto mb-4 h-14 w-14 text-gray-300" />
      <h3 className="mb-1 text-lg font-bold text-gray-900">
        {nothingYet ? 'Este almacén todavía no tiene existencias' : 'Ninguna clave coincide con lo que buscas'}
      </h3>
      <p className="mx-auto max-w-[60ch] text-sm text-gray-500">
        {nothingYet
          ? 'La existencia entra con un inventario físico (lo que se contó en el almacén) o con las entradas por compra.'
          : 'Cambia el filtro o la búsqueda. Para ver todas las claves elige «Todo el catálogo».'}
      </p>
      {nothingYet && canMove && (
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href={`${RAW_BASE}/inventario-fisico`}>
            <Button type="button">Hacer inventario físico</Button>
          </Link>
          <Link href={`${RAW_BASE}/entradas/nuevo`}>
            <Button type="button" variant="outline">
              Registrar una entrada
            </Button>
          </Link>
        </div>
      )}
    </div>
  );
}
