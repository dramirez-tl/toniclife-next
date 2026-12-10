'use client';

// Materia Prima › Kardex: todos los movimientos de una clave en el almacén
// elegido, del más reciente al más antiguo, con el saldo del lote y de la clave
// después de cada uno.

import { Suspense, useMemo, useState } from 'react';
import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DataTable, DataTablePagination, type DataTableColumn } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { useRawKardex, useRawLots, useRawMaterialItem } from '@/hooks/useRawMaterials';
import {
  formatDay,
  formatInstant,
  formatQuantity,
  formatUnitCost,
  isIsoDay,
  rawErrorMessage,
} from '@/lib/raw-materials';
import type { RawKardexRow, RawMaterialLookup } from '@/types/raw-materials';
import { RawMaterialsScreen, type RawScreenContext } from '@/components/raw-materials/RawMaterialsScreen';
import { Pill, SignedQty } from '@/components/raw-materials/RawBits';
import { RawItemPicker } from '@/components/raw-materials/RawPickers';
import { MovementDetailDialog } from '@/components/raw-materials/MovementDetailDialog';

export default function MateriaPrimaKardexPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Kardex de materia prima"
        subtitle="Cada entrada y salida de una clave, con su saldo"
        icon={ClipboardDocumentListIcon}
      >
        {(ctx) => <Kardex ctx={ctx} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function Kardex({ ctx }: { ctx: RawScreenContext }) {
  const { warehouse } = ctx;
  const { get, getNumber, setParams } = useQueryFilters({ lote: 'all', page: '1', limit: '100' });
  const paramItemId = get('insumo');
  const lotId = get('lote');
  const from = get('desde');
  const to = get('hasta');
  const page = getNumber('page') || 1;
  const limit = getNumber('limit') || 100;

  // La clave puede llegar por enlace (?insumo=) o elegirse aquí.
  const [picked, setPicked] = useState<RawMaterialLookup | null>(null);
  const linked = useRawMaterialItem(picked || !paramItemId ? null : paramItemId);
  const linkedItem = linked.data;
  const item = useMemo<RawMaterialLookup | null>(() => {
    if (picked) return picked;
    if (!linkedItem) return null;
    return {
      id: linkedItem.id,
      code: linkedItem.code,
      name: linkedItem.name,
      kind: linkedItem.kind,
      unit: linkedItem.unit,
      unitConfirmed: linkedItem.unitConfirmed,
      tracksExpiration: linkedItem.tracksExpiration,
    };
  }, [picked, linkedItem]);
  const unit = item?.unit ?? 'g';
  const movementLabels = ctx.movementLabels;
  const currencyCode = warehouse.currencyCode;

  const [openMovement, setOpenMovement] = useState<string | null>(null);

  const lots = useRawLots(item ? { warehouseId: warehouse.id, rawMaterialId: item.id, filter: 'all' } : null, !!item);
  const lotOptions = useMemo(
    () =>
      (lots.data?.items ?? []).map((lot) => ({
        value: lot.id,
        label: lot.lotNumber,
        hint: `${formatQuantity(lot.quantity, lot.unit)}${lot.expirationDate ? ` · caduca ${formatDay(lot.expirationDate)}` : ''}`,
      })),
    [lots.data],
  );
  const stockNow = useMemo(
    () => (lots.data?.items ?? []).reduce((sum, lot) => sum + lot.quantity, 0),
    [lots.data],
  );

  const datesOk = (!from || isIsoDay(from)) && (!to || isIsoDay(to)) && (!from || !to || from <= to);
  const query = useMemo(
    () =>
      item && datesOk
        ? {
            warehouseId: warehouse.id,
            rawMaterialId: item.id,
            lotId: lotId !== 'all' && lotOptions.some((o) => o.value === lotId) ? lotId : undefined,
            from: from || undefined,
            to: to || undefined,
            page,
            limit,
          }
        : null,
    [item, datesOk, warehouse.id, lotId, lotOptions, from, to, page, limit],
  );
  const { data, isLoading, isFetching, error } = useRawKardex(query);

  const columns: DataTableColumn<RawKardexRow>[] = useMemo(
    () => [
      {
        key: 'date',
        header: 'Fecha',
        render: (row) => (
          <div className="leading-tight">
            <p className="text-sm text-gray-900">{formatDay(row.occurredOn)}</p>
            <p className="text-xs text-gray-500">capturado {formatInstant(row.createdAt)}</p>
          </div>
        ),
      },
      {
        key: 'folio',
        header: 'Movimiento',
        cellClassName: 'max-w-[320px]',
        render: (row) => (
          <div className="min-w-0 leading-tight">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="font-mono text-sm font-semibold text-primary underline-offset-2 hover:underline"
                onClick={() => setOpenMovement(row.movementId)}
              >
                {row.folio}
              </button>
              <span className="text-sm text-gray-700">{movementLabels[row.type] ?? row.type}</span>
              {row.cancelled && <Pill tone="danger">Cancelado</Pill>}
              {row.isReversal && <Pill tone="muted">Cancelación</Pill>}
            </div>
            <p className="truncate text-xs text-gray-500" title={kardexReference(row)}>
              {kardexReference(row)}
            </p>
          </div>
        ),
      },
      {
        key: 'lot',
        header: 'Lote',
        render: (row) => <span className="font-mono text-sm text-gray-900">{row.lotNumber}</span>,
      },
      {
        key: 'quantity',
        header: 'Cantidad',
        headerClassName: 'text-right',
        cellClassName: 'text-right',
        render: (row) => <SignedQty value={row.quantity} unit={unit} />,
      },
      {
        key: 'lotAfter',
        header: 'Saldo del lote',
        headerClassName: 'text-right',
        cellClassName: 'text-right text-sm tabular-nums text-gray-700',
        render: (row) => formatQuantity(row.lotAfter, unit),
      },
      {
        key: 'itemAfter',
        header: 'Saldo de la clave',
        headerClassName: 'text-right',
        cellClassName: 'text-right text-sm font-semibold tabular-nums text-gray-900',
        render: (row) => formatQuantity(row.itemAfter, unit),
      },
      {
        key: 'cost',
        header: 'Costo',
        headerClassName: 'text-right',
        cellClassName: 'text-right text-sm text-gray-700',
        render: (row) =>
          row.unitCost === null ? (
            <span className="text-gray-300">—</span>
          ) : (
            formatUnitCost(row.unitCost, unit, currencyCode)
          ),
      },
      {
        key: 'user',
        header: 'Capturó',
        cellClassName: 'text-sm text-gray-600',
        render: (row) => row.createdByName ?? '—',
      },
    ],
    [unit, movementLabels, currencyCode, setOpenMovement],
  );

  return (
    <div className="space-y-6">
      <Card className="py-0">
        <CardContent className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_170px_170px]">
          <div className="space-y-1.5">
            <Label htmlFor="mp-kardex-item">Insumo</Label>
            <RawItemPicker
              id="mp-kardex-item"
              value={item}
              onChange={(next) => {
                setPicked(next);
                setParams({ insumo: next?.id ?? null, lote: null, page: null });
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-kardex-lot">Lote</Label>
            <SearchableSelect
              id="mp-kardex-lot"
              options={lotOptions}
              value={lotId}
              onChange={(val) => setParams({ lote: val, page: null })}
              allLabel="Todos los lotes"
              allValue="all"
              disabled={!item}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-kardex-from">Desde</Label>
            <Input
              id="mp-kardex-from"
              type="date"
              value={from}
              max={to || ctx.today}
              onChange={(e) => setParams({ desde: e.target.value || null, page: null })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-kardex-to">Hasta</Label>
            <Input
              id="mp-kardex-to"
              type="date"
              value={to}
              min={from || undefined}
              max={ctx.today}
              onChange={(e) => setParams({ hasta: e.target.value || null, page: null })}
            />
          </div>
        </CardContent>
      </Card>

      {!item ? (
        <Card>
          <CardContent className="px-6 py-12 text-center">
            <ClipboardDocumentListIcon className="mx-auto mb-4 h-14 w-14 text-gray-300" />
            <h3 className="mb-1 text-lg font-bold text-gray-900">
              {linked.isLoading ? 'Cargando la clave…' : 'Elige un insumo para ver su kardex'}
            </h3>
            <p className="mx-auto max-w-[60ch] text-sm text-gray-500">
              Verás cada entrada, salida, merma, traspaso y ajuste de esa clave en {warehouse.name}, con el saldo
              que quedó después de cada movimiento.
            </p>
          </CardContent>
        </Card>
      ) : !datesOk ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            Revisa las fechas: «Desde» no puede ser posterior a «Hasta».
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            {rawErrorMessage(error, 'No se pudo cargar el kardex.')}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm text-gray-700">
              <span className="font-mono font-semibold text-gray-900">{item.code}</span> · {item.name}
              {!item.unitConfirmed && <span className="ml-2 text-amber-700">(unidad por confirmar)</span>}
            </p>
            <p className="text-sm text-gray-600">
              Existencia hoy en {warehouse.name}:{' '}
              <span className="font-semibold text-gray-900">
                {lots.isLoading ? '…' : formatQuantity(stockNow, item.unit)}
              </span>
            </p>
          </div>

          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable<RawKardexRow>
                columns={columns}
                data={data?.items ?? []}
                getRowKey={(row) => row.lineId}
                isLoading={isLoading}
                loadingRows={10}
                minWidthClassName="min-w-[1100px]"
                emptyState={
                  <div className="px-6 py-12 text-center">
                    <h3 className="mb-1 text-lg font-bold text-gray-900">Sin movimientos</h3>
                    <p className="text-sm text-gray-500">
                      Esta clave no tiene movimientos en este almacén con los filtros elegidos.
                    </p>
                  </div>
                }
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
            pageSizeOptions={[50, 100, 200]}
          />
        </>
      )}

      <MovementDetailDialog
        movementId={openMovement}
        onClose={() => setOpenMovement(null)}
        canCancel={ctx.can.adjust}
        wasteLabels={ctx.wasteLabels}
        onOpenMovement={setOpenMovement}
      />
    </div>
  );
}

/** De dónde vino o a dónde fue: proveedor, lote de producción, producto o la nota. */
function kardexReference(row: RawKardexRow): string {
  const parts: string[] = [];
  if (row.supplierName) parts.push(row.supplierName);
  if (row.supplierInvoice) parts.push(`factura ${row.supplierInvoice}`);
  if (row.productionLot) parts.push(`lote de producción ${row.productionLot}`);
  if (row.productName) parts.push(row.productName);
  if (row.notes) parts.push(row.notes);
  return parts.join(' · ');
}
