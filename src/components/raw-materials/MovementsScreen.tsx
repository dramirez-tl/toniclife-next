'use client';

// Materia Prima › Entradas, Salidas y Merma: la lista de movimientos del almacén
// elegido. Las tres pantallas son la misma lista con otro filtro de fondo:
//   entradas → lo que entra (compras, devoluciones de producción, traspasos recibidos…)
//   salidas  → lo que sale (a producción, a proveedor, merma, traspasos enviados…)
//   merma    → solo la merma
// Clic en un renglón abre el detalle; ahí se cancela (con raw_materials:adjust).
// Con ?mov=<id> en la dirección se abre ese movimiento al cargar (así enlazan
// otras pantallas).

import { Suspense, useMemo, useState, type ComponentType } from 'react';
import Link from 'next/link';
import {
  ArrowDownOnSquareIcon,
  ArrowUpOnSquareIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DataTable, DataTablePagination, type DataTableColumn } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useRawMovements } from '@/hooks/useRawMaterials';
import { formatDay, formatMoney, isIsoDay, rawErrorMessage } from '@/lib/raw-materials';
import type {
  ManualMovementType,
  MovementType,
  RawMovementListRow,
  RawMovementsQuery,
  WasteReason,
} from '@/types/raw-materials';
import { RAW_BASE, RawMaterialsScreen, type RawScreenContext } from './RawMaterialsScreen';
import { Pill } from './RawBits';
import { MovementDetailDialog } from './MovementDetailDialog';

export type MovementGroup = 'entradas' | 'salidas' | 'merma';

export interface MovementGroupConfig {
  /** Lista. */
  title: string;
  subtitle: string;
  icon: ComponentType<{ className?: string }>;
  /** Filtro de fondo de la lista. */
  direction?: 'in' | 'out';
  fixedType?: MovementType;
  /** Tipos que ofrece el filtro de la lista (vacío = sin filtro de tipo). */
  filterTypes: MovementType[];
  /** Captura. */
  formTitle: string;
  formSubtitle: string;
  /** Tipos que se pueden capturar; el primero es el sugerido. */
  formTypes: ManualMovementType[];
  newLabel: string;
  listHref: string;
  newHref: string;
  /** Para los textos: «entradas», «salidas», «mermas». */
  plural: string;
  searchPlaceholder: string;
}

export const MOVEMENT_GROUPS: Record<MovementGroup, MovementGroupConfig> = {
  entradas: {
    title: 'Entradas de materia prima',
    subtitle: 'Compras, devoluciones de producción y todo lo que entra al almacén',
    icon: ArrowDownOnSquareIcon,
    direction: 'in',
    filterTypes: ['purchase_entry', 'production_return', 'other_entry', 'transfer_in'],
    formTitle: 'Registrar entrada',
    formSubtitle: 'Lo que entra al almacén: por compra, devuelto por producción u otra entrada',
    formTypes: ['purchase_entry', 'production_return', 'other_entry'],
    newLabel: 'Registrar entrada',
    listHref: `${RAW_BASE}/entradas`,
    newHref: `${RAW_BASE}/entradas/nuevo`,
    plural: 'entradas',
    searchPlaceholder: 'Buscar por folio, factura, lote de producción, producto o clave…',
  },
  salidas: {
    title: 'Salidas de materia prima',
    subtitle: 'Lo que se surte a producción, se devuelve al proveedor o sale del almacén',
    icon: ArrowUpOnSquareIcon,
    direction: 'out',
    filterTypes: ['production_issue', 'supplier_return', 'other_exit', 'waste', 'transfer_out'],
    formTitle: 'Registrar salida',
    formSubtitle: 'Lo que sale del almacén: a producción, de vuelta al proveedor u otra salida',
    formTypes: ['production_issue', 'supplier_return', 'other_exit'],
    newLabel: 'Registrar salida',
    listHref: `${RAW_BASE}/salidas`,
    newHref: `${RAW_BASE}/salidas/nuevo`,
    plural: 'salidas',
    searchPlaceholder: 'Buscar por folio, lote de producción, producto, factura o clave…',
  },
  merma: {
    title: 'Merma',
    subtitle: 'Lo que se da de baja: caducado, dañado, derrames, muestras de calidad',
    icon: TrashIcon,
    fixedType: 'waste',
    filterTypes: [],
    formTitle: 'Registrar merma',
    formSubtitle: 'Da de baja lo caducado, dañado o perdido, lote por lote',
    formTypes: ['waste'],
    newLabel: 'Registrar merma',
    listHref: `${RAW_BASE}/merma`,
    newHref: `${RAW_BASE}/merma/nuevo`,
    plural: 'mermas',
    searchPlaceholder: 'Buscar por folio o clave…',
  },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function MovementsScreen({ group }: { group: MovementGroup }) {
  const config = MOVEMENT_GROUPS[group];
  return (
    <Suspense>
      <RawMaterialsScreen
        title={config.title}
        subtitle={config.subtitle}
        icon={config.icon}
        actions={(ctx) =>
          ctx.can.move ? (
            <Link href={config.newHref}>
              <Button type="button" variant="secondary">
                <PlusIcon className="h-5 w-5" />
                {config.newLabel}
              </Button>
            </Link>
          ) : null
        }
      >
        {(ctx) => <MovementsList key={ctx.warehouse.id} ctx={ctx} config={config} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

/** Proveedor, factura, lote de producción… lo que identifica al movimiento, en dos renglones. */
function referenceOf(
  row: RawMovementListRow,
  wasteLabels: Partial<Record<WasteReason, string>>,
): { main: string | null; rest: string | null } {
  const parts = [
    row.supplierName,
    row.supplierInvoice ? `Factura ${row.supplierInvoice}` : null,
    row.productionLot ? `Lote de producción ${row.productionLot}` : null,
    row.productName,
    row.wasteReason ? (wasteLabels[row.wasteReason] ?? row.wasteReason) : null,
    row.internalReference ? `Folio interno ${row.internalReference}` : null,
  ].filter((p): p is string => !!p);
  return { main: parts[0] ?? null, rest: parts.length > 1 ? parts.slice(1).join(' · ') : null };
}

function MovementsList({ ctx, config }: { ctx: RawScreenContext; config: MovementGroupConfig }) {
  const { warehouse, can, movementLabels, wasteLabels } = ctx;
  const { get, getNumber, setParams } = useQueryFilters({ type: 'all', page: '1', limit: '50' });
  const typeFilter = get('type');
  const from = get('from');
  const to = get('to');
  const page = getNumber('page') || 1;
  const limit = getNumber('limit') || 50;
  const linkedMovement = get('mov');

  const [searchInput, setSearchInput] = useState(get('search'));
  const search = useDebouncedValue(searchInput, 300);
  const [openId, setOpenId] = useState<string | null>(null);
  const detailId = openId ?? (UUID.test(linkedMovement) ? linkedMovement : null);

  const fromOk = isIsoDay(from);
  const toOk = isIsoDay(to);
  const rangeInverted = fromOk && toOk && from > to;
  const typeOk = (config.filterTypes as string[]).includes(typeFilter);

  const query: RawMovementsQuery = useMemo(
    () => ({
      warehouseId: warehouse.id,
      direction: config.direction,
      type: config.fixedType ?? (typeOk ? (typeFilter as MovementType) : undefined),
      from: fromOk && !rangeInverted ? from : undefined,
      to: toOk && !rangeInverted ? to : undefined,
      search: search.trim() || undefined,
      page,
      limit,
    }),
    [warehouse.id, config, typeOk, typeFilter, fromOk, toOk, rangeInverted, from, to, search, page, limit],
  );
  const { data, isLoading, isFetching, error } = useRawMovements(query);

  const hasFilters = !!search.trim() || typeOk || fromOk || toOk;
  const currency = warehouse.currencyCode;

  const closeDetail = () => {
    setOpenId(null);
    if (linkedMovement) setParams({ mov: null, page: String(page) });
  };

  const columns: DataTableColumn<RawMovementListRow>[] = [
    {
      key: 'folio',
      header: 'Folio',
      render: (row) => (
        <button
          type="button"
          onClick={() => setOpenId(row.id)}
          className="font-mono text-sm font-semibold text-primary underline-offset-2 hover:underline"
        >
          {row.folio}
        </button>
      ),
    },
    {
      key: 'occurredOn',
      header: 'Fecha',
      cellClassName: 'whitespace-nowrap text-sm text-gray-900',
      render: (row) => formatDay(row.occurredOn),
    },
    {
      key: 'type',
      header: 'Tipo',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <span className="text-sm text-gray-900">{row.typeLabel}</span>
          {row.cancelled && <Pill tone="danger">Cancelado</Pill>}
          {row.isReversal && <Pill tone="muted">Cancelación</Pill>}
        </div>
      ),
    },
    {
      key: 'reference',
      header: 'Referencia',
      cellClassName: 'max-w-[340px]',
      render: (row) => {
        const ref = referenceOf(row, wasteLabels);
        if (!ref.main && !row.notes) return <span className="text-gray-300">—</span>;
        return (
          <div className="min-w-0">
            {ref.main && (
              <p className="truncate text-sm font-medium text-gray-900" title={ref.main}>
                {ref.main}
              </p>
            )}
            {ref.rest && (
              <p className="truncate text-xs text-gray-600" title={ref.rest}>
                {ref.rest}
              </p>
            )}
            {row.notes && (
              <p className="truncate text-xs italic text-gray-500" title={row.notes}>
                {row.notes}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'lines',
      header: 'Partidas',
      cellClassName: 'max-w-[300px]',
      render: (row) =>
        row.singleItem ? (
          <div className="min-w-0">
            <p className="truncate text-sm text-gray-900" title={row.singleItem}>
              {row.singleItem}
            </p>
            {row.lines > 1 && <p className="text-xs text-gray-500">{row.lines} partidas</p>}
          </div>
        ) : (
          <span className="text-sm text-gray-700">{row.lines} partidas</span>
        ),
    },
    {
      key: 'value',
      header: `Valor (${currency})`,
      headerClassName: 'text-right',
      cellClassName: 'text-right text-sm tabular-nums',
      render: (row) =>
        row.value === null ? (
          <span className="text-gray-300">—</span>
        ) : (
          <span className="text-gray-900">{formatMoney(row.value, currency).replace(` ${currency}`, '')}</span>
        ),
    },
    {
      key: 'createdBy',
      header: 'Capturó',
      cellClassName: 'text-sm text-gray-600',
      render: (row) => row.createdByName ?? <span className="text-gray-300">—</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <Card className="py-0">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <Input
                type="search"
                aria-label="Buscar movimiento"
                placeholder={config.searchPlaceholder}
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setParams({ search: e.target.value, page: null });
                }}
                className="w-full pl-10"
              />
            </div>
            {config.filterTypes.length > 0 && (
              <SearchableSelect
                aria-label="Tipo de movimiento"
                options={config.filterTypes.map((t) => ({ value: t, label: movementLabels[t] }))}
                value={typeOk ? typeFilter : 'all'}
                onChange={(val) => setParams({ type: val, page: null })}
                allLabel="Todos los tipos"
                allValue="all"
                className="xl:w-[250px]"
              />
            )}
            <div className="flex items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="mp-mov-from" className="text-xs text-gray-600">
                  Desde
                </Label>
                <Input
                  id="mp-mov-from"
                  type="date"
                  value={from}
                  max={ctx.today}
                  aria-invalid={rangeInverted || undefined}
                  onChange={(e) => setParams({ from: e.target.value, page: null })}
                  className="w-[160px]"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mp-mov-to" className="text-xs text-gray-600">
                  Hasta
                </Label>
                <Input
                  id="mp-mov-to"
                  type="date"
                  value={to}
                  max={ctx.today}
                  aria-invalid={rangeInverted || undefined}
                  onChange={(e) => setParams({ to: e.target.value, page: null })}
                  className="w-[160px]"
                />
              </div>
            </div>
          </div>
          {rangeInverted && (
            <p className="mt-2 text-sm text-red-700">
              La fecha «Desde» es posterior a «Hasta»: mientras tanto no se filtra por fecha.
            </p>
          )}
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            {rawErrorMessage(error, 'No se pudieron cargar los movimientos.')}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable<RawMovementListRow>
                columns={columns}
                data={data?.items ?? []}
                getRowKey={(row) => row.id}
                isLoading={isLoading}
                loadingRows={10}
                minWidthClassName="min-w-[1040px]"
                rowClassName={(row) =>
                  `cursor-pointer border-b border-border transition-colors hover:bg-muted/50${
                    row.cancelled || row.isReversal ? ' bg-gray-50/60 text-gray-500' : ''
                  }`
                }
                onRowClick={(row) => setOpenId(row.id)}
                emptyState={<EmptyMovements config={config} hasFilters={hasFilters} canMove={can.move} />}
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

      <MovementDetailDialog
        movementId={detailId}
        onClose={closeDetail}
        canCancel={can.adjust}
        wasteLabels={wasteLabels}
        onOpenMovement={(id) => setOpenId(id)}
      />
    </div>
  );
}

function EmptyMovements({
  config,
  hasFilters,
  canMove,
}: {
  config: MovementGroupConfig;
  hasFilters: boolean;
  canMove: boolean;
}) {
  const Icon = config.icon;
  return (
    <div className="px-6 py-12 text-center">
      <Icon className="mx-auto mb-4 h-14 w-14 text-gray-300" />
      <h3 className="mb-1 text-lg font-bold text-gray-900">
        {hasFilters
          ? 'Ningún movimiento coincide con lo que buscas'
          : `Este almacén todavía no tiene ${config.plural} registradas`}
      </h3>
      <p className="mx-auto max-w-[60ch] text-sm text-gray-500">
        {hasFilters
          ? 'Cambia la búsqueda, el tipo o las fechas.'
          : 'Cada movimiento queda con su folio, sus lotes y quién lo capturó.'}
      </p>
      {!hasFilters && canMove && (
        <div className="mt-5 flex justify-center">
          <Link href={config.newHref}>
            <Button type="button">
              <PlusIcon className="h-5 w-5" />
              {config.newLabel}
            </Button>
          </Link>
        </div>
      )}
    </div>
  );
}
