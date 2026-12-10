'use client';

// Lo capturado en un inventario físico y su efecto: los totales (cuántos lotes
// suben, bajan, coinciden…) y la tabla renglón por renglón con lo que hay en
// sistema, lo contado y la diferencia.
//
// El API manda TODOS los renglones del inventario (hasta 6,000), así que la
// búsqueda, los filtros y las páginas se resuelven aquí, sin volver a pedirlos.

import { useMemo, useState } from 'react';
import {
  ArrowPathIcon,
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
  ArrowsRightLeftIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
  MagnifyingGlassIcon,
  NoSymbolIcon,
  PencilSquareIcon,
  SparklesIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DataTable, DataTablePagination, type DataTableColumn } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { cn } from '@/lib/utils';
import { useDeleteRawCountLine } from '@/hooks/useRawMaterials';
import { daysBetween, formatDay, formatQuantity, formatUnitCost, rawErrorMessage } from '@/lib/raw-materials';
import type { RawCountDetail, RawCountLine } from '@/types/raw-materials';
import { ItemCell, Pill, Qty, SignedQty, StatTile } from './RawBits';

const PAGE_SIZE = 100;

type LineFilter = 'all' | 'diff' | 'up' | 'down' | 'match' | 'new' | 'uncounted';

const formatNumber = (n: number) => n.toLocaleString('es-MX');

/** Para buscar sin que importen mayúsculas ni acentos. */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Mismos criterios que los totales del API. */
function matchesFilter(line: RawCountLine, filter: LineFilter): boolean {
  switch (filter) {
    case 'diff':
      return line.difference !== 0;
    case 'up':
      return line.difference > 0;
    case 'down':
      return line.difference < 0;
    case 'match':
      return !line.uncounted && line.difference === 0;
    case 'new':
      return !line.uncounted && line.isNewLot && line.countedQuantity > 0;
    case 'uncounted':
      return line.uncounted;
    default:
      return true;
  }
}

const lineKey = (line: RawCountLine) => line.id ?? `sin-contar-${line.rawMaterialId}-${line.lotNumber}`;

interface CountLinesTableProps {
  count: RawCountDetail;
  currencyCode: string;
  today: string;
  /** En captura y con permiso de capturar: se puede corregir o quitar un renglón. */
  canEdit: boolean;
  onEdit: (line: RawCountLine) => void;
  /** Renglón que se está corrigiendo (se resalta). */
  editingLineId: string | null;
  /** Renglón cuyos datos se están preparando para corregirlo. */
  loadingEditId: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export function CountLinesTable({
  count,
  currencyCode,
  today,
  canEdit,
  onEdit,
  editingLineId,
  loadingEditId,
  isRefreshing,
  onRefresh,
}: CountLinesTableProps) {
  const deleteLine = useDeleteRawCountLine();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LineFilter>('all');
  const [page, setPage] = useState(1);
  const [removing, setRemoving] = useState<RawCountLine | null>(null);

  const { status, scope, totals, lines } = count;
  const isDraft = status === 'draft';
  const isApplied = status === 'applied';
  const isCancelled = status === 'cancelled';
  const isFull = scope === 'full';

  const filtered = useMemo(() => {
    const term = fold(search.trim());
    return lines.filter((line) => {
      if (!matchesFilter(line, filter)) return false;
      if (!term) return true;
      return fold(`${line.code} ${line.name} ${line.lotNumber}`).includes(term);
    });
  }, [lines, search, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filtered, currentPage],
  );

  const pickFilter = (next: LineFilter) => {
    setFilter((prev) => (prev === next ? 'all' : next));
    setPage(1);
  };

  const confirmRemove = async () => {
    if (!removing?.id) return;
    try {
      await deleteLine.mutateAsync({ id: count.id, lineId: removing.id });
      toast.success(`Se quitó del conteo: ${removing.code}, lote ${removing.lotNumber}`);
      setRemoving(null);
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo quitar el renglón'));
    }
  };

  const filterOptions = useMemo(() => {
    const options: Array<{ value: LineFilter; label: string }> = [
      { value: 'diff', label: 'Solo con diferencia' },
      { value: 'up', label: 'Suben' },
      { value: 'down', label: 'Bajan' },
      { value: 'match', label: 'Coinciden' },
    ];
    if (isDraft) options.push({ value: 'new', label: 'Lotes nuevos' });
    if (isFull) options.push({ value: 'uncounted', label: 'Sin contar' });
    return options;
  }, [isDraft, isFull]);

  const columns = useMemo<DataTableColumn<RawCountLine>[]>(() => {
    const cols: DataTableColumn<RawCountLine>[] = [
      {
        key: 'item',
        header: 'Insumo',
        cellClassName: 'max-w-[320px]',
        render: (line) => <ItemCell code={line.code} name={line.name} />,
      },
      {
        key: 'lot',
        header: 'Lote',
        render: (line) => (
          <div className="flex flex-col items-start gap-1">
            <span className="font-mono text-sm text-gray-900">{line.lotNumber}</span>
            {!line.uncounted && line.isNewLot && line.countedQuantity > 0 && <Pill tone="info">Lote nuevo</Pill>}
            {line.uncounted && (
              <Pill tone="warning">{isDraft ? 'Sin contar → quedará en cero' : 'Sin contar → quedó en cero'}</Pill>
            )}
          </div>
        ),
      },
      {
        key: 'expiry',
        header: 'Caducidad',
        render: (line) => {
          if (!line.expirationDate) return <span className="text-sm text-gray-400">Sin caducidad</span>;
          const expired = (daysBetween(today, line.expirationDate) ?? 0) < 0;
          return (
            <div className="flex flex-col items-start gap-1">
              <span className="whitespace-nowrap text-sm text-gray-900">{formatDay(line.expirationDate)}</span>
              {expired && <Pill tone="danger">Caducado</Pill>}
            </div>
          );
        },
      },
    ];

    if (!isCancelled) {
      cols.push({
        key: 'system',
        header: isApplied ? 'En sistema (al aplicar)' : 'En sistema',
        headerClassName: 'text-right',
        cellClassName: 'text-right',
        render: (line) => <Qty value={line.systemQuantity} unit={line.unit} muted={line.systemQuantity === 0} />,
      });
    }

    cols.push({
      key: 'counted',
      header: 'Contado',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (line) =>
        line.uncounted ? (
          <span className="text-sm text-gray-500">No se contó</span>
        ) : (
          <Qty value={line.countedQuantity} unit={line.unit} muted={line.countedQuantity === 0} />
        ),
    });

    if (!isCancelled) {
      cols.push({
        key: 'difference',
        header: 'Diferencia',
        headerClassName: 'text-right',
        cellClassName: 'text-right whitespace-nowrap',
        render: (line) => <SignedQty value={line.difference} unit={line.unit} />,
      });
    }

    cols.push(
      {
        key: 'cost',
        header: 'Costo',
        headerClassName: 'text-right',
        cellClassName: 'text-right whitespace-nowrap',
        render: (line) =>
          line.unitCost === null ? (
            <span className="text-sm text-gray-400">—</span>
          ) : (
            <span className="text-sm tabular-nums text-gray-900">
              {formatUnitCost(line.unitCost, line.unit, currencyCode)}
            </span>
          ),
      },
      {
        key: 'notes',
        header: 'Nota',
        cellClassName: 'max-w-[260px]',
        render: (line) =>
          line.notes ? (
            <span className="block break-words text-sm text-gray-700">{line.notes}</span>
          ) : (
            <span className="text-sm text-gray-400">—</span>
          ),
      },
    );

    if (canEdit) {
      cols.push({
        key: 'actions',
        header: '',
        cellClassName: 'text-right',
        render: (line) =>
          line.id ? (
            <div className="flex justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onEdit(line)}
                disabled={loadingEditId !== null}
                aria-label={`Corregir ${line.code}, lote ${line.lotNumber}`}
                title="Corregir"
              >
                {loadingEditId === line.id ? (
                  <ArrowPathIcon className="h-4 w-4 animate-spin" />
                ) : (
                  <PencilSquareIcon className="h-4 w-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRemoving(line)}
                disabled={line.id === editingLineId}
                aria-label={`Quitar ${line.code}, lote ${line.lotNumber}`}
                title="Quitar del conteo"
                className="text-red-700 hover:bg-red-50 hover:text-red-800"
              >
                <TrashIcon className="h-4 w-4" />
              </Button>
            </div>
          ) : null,
      });
    }

    return cols;
  }, [canEdit, currencyCode, editingLineId, isApplied, isCancelled, isDraft, loadingEditId, onEdit, today]);

  const uncountedLabel = isDraft ? 'Sin contar: quedarán en cero' : 'Sin contar: quedaron en cero';
  const tileCount = 5 + (isDraft ? 1 : 0) + (isFull ? 1 : 0);
  const tileColumns =
    tileCount === 7 ? 'xl:grid-cols-4 2xl:grid-cols-7' : tileCount === 6 ? 'xl:grid-cols-6' : 'xl:grid-cols-5';

  return (
    <div className="space-y-4">
      {!isCancelled && (
        <div className={cn('grid grid-cols-2 gap-3 md:grid-cols-3', tileColumns)}>
          <StatTile
            label="Renglones capturados"
            value={formatNumber(totals.lines)}
            icon={ClipboardDocumentListIcon}
            active={filter === 'all'}
            onClick={() => pickFilter('all')}
          />
          <StatTile
            label={isApplied ? 'Ajustes hechos' : 'Ajustes por hacer'}
            value={formatNumber(totals.adjustments)}
            hint="Lotes con diferencia"
            icon={ArrowsRightLeftIcon}
            tone={totals.adjustments > 0 ? 'warning' : 'neutral'}
            active={filter === 'diff'}
            onClick={() => pickFilter('diff')}
          />
          <StatTile
            label={isApplied ? 'Subieron' : 'Suben'}
            value={formatNumber(totals.increases)}
            hint="Hay más de lo que decía el sistema"
            icon={ArrowTrendingUpIcon}
            tone="ok"
            active={filter === 'up'}
            onClick={() => pickFilter('up')}
          />
          <StatTile
            label={isApplied ? 'Bajaron' : 'Bajan'}
            value={formatNumber(totals.decreases)}
            hint="Hay menos de lo que decía el sistema"
            icon={ArrowTrendingDownIcon}
            tone={totals.decreases > 0 ? 'danger' : 'neutral'}
            active={filter === 'down'}
            onClick={() => pickFilter('down')}
          />
          <StatTile
            label="Coinciden"
            value={formatNumber(totals.matches)}
            hint="Sin diferencia"
            icon={CheckCircleIcon}
            active={filter === 'match'}
            onClick={() => pickFilter('match')}
          />
          {isDraft && (
            <StatTile
              label="Lotes nuevos"
              value={formatNumber(totals.newLots)}
              hint="Se dan de alta al aplicar"
              icon={SparklesIcon}
              active={filter === 'new'}
              onClick={() => pickFilter('new')}
            />
          )}
          {isFull && (
            <StatTile
              label={uncountedLabel}
              value={formatNumber(totals.uncountedLots)}
              hint="Lotes con existencia que no están en el conteo"
              icon={NoSymbolIcon}
              tone={totals.uncountedLots > 0 ? 'warning' : 'neutral'}
              active={filter === 'uncounted'}
              onClick={() => pickFilter('uncounted')}
            />
          )}
        </div>
      )}

      <Card className="py-0">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-gray-900">
                {isDraft ? 'Lo capturado y su efecto' : 'Renglones del inventario'}
              </h2>
              <p className="text-sm text-gray-600">
                {isDraft
                  ? 'La diferencia se calcula contra la existencia de este momento. Nada cambia hasta aplicar.'
                  : isApplied
                    ? '«En sistema» es la existencia que había en el instante en que se aplicó.'
                    : 'Este inventario se canceló: lo capturado no cambió ninguna existencia.'}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative sm:w-[260px]">
                <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar clave, nombre o lote"
                  aria-label="Buscar en los renglones por clave, nombre o lote"
                  className="pl-8"
                />
              </div>
              {!isCancelled && (
                <SearchableSelect
                  aria-label="Qué renglones ver"
                  options={filterOptions}
                  value={filter}
                  onChange={(val) => {
                    setFilter(val as LineFilter);
                    setPage(1);
                  }}
                  allLabel="Todos los renglones"
                  allValue="all"
                  className="sm:w-[210px]"
                />
              )}
              {isDraft && (
                <Button type="button" variant="outline" onClick={onRefresh} disabled={isRefreshing}>
                  <ArrowPathIcon className={cn('h-4 w-4', isRefreshing && 'animate-spin')} />
                  Actualizar
                </Button>
              )}
            </div>
          </div>

          <DataTable
            columns={columns}
            data={pageRows}
            getRowKey={lineKey}
            minWidthClassName="min-w-[980px]"
            rowClassName={(line) =>
              cn(
                'border-b border-border transition-colors',
                line.id !== null && line.id === editingLineId
                  ? 'bg-sky-50'
                  : line.uncounted
                    ? 'bg-amber-50/60'
                    : 'hover:bg-muted/50',
              )
            }
            emptyState={
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-gray-900">
                  {lines.length === 0 ? 'Todavía no hay renglones capturados' : 'Ningún renglón coincide'}
                </p>
                <p className="mt-1 text-sm text-gray-600">
                  {lines.length === 0
                    ? isDraft
                      ? 'Sube la plantilla de Excel o captura un renglón a mano.'
                      : 'Este inventario no tiene renglones.'
                    : 'Cambia la búsqueda o elige «Todos los renglones».'}
                </p>
              </div>
            }
          />

          {filtered.length > 0 && (
            <DataTablePagination
              currentPage={currentPage}
              pageSize={PAGE_SIZE}
              totalItems={filtered.length}
              onPageChange={setPage}
              className="mt-0"
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && !deleteLine.isPending && setRemoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Quitar este renglón del conteo?</DialogTitle>
            <DialogDescription>
              Solo se quita de este inventario; las existencias no cambian.
            </DialogDescription>
          </DialogHeader>
          {removing && (
            <div className="space-y-3 text-sm">
              <div className="rounded-md border border-border bg-gray-50 p-3">
                <p className="font-mono font-semibold text-gray-900">{removing.code}</p>
                <p className="text-gray-700">{removing.name}</p>
                <p className="mt-1 text-gray-700">
                  Lote <span className="font-mono">{removing.lotNumber}</span> · contado{' '}
                  {formatQuantity(removing.countedQuantity, removing.unit)}
                </p>
              </div>
              {isFull && removing.systemQuantity > 0 && (
                <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  El inventario es completo: si no vuelves a capturar este lote, al aplicar quedará en cero (hoy tiene{' '}
                  {formatQuantity(removing.systemQuantity, removing.unit)}).
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemoving(null)} disabled={deleteLine.isPending}>
              No quitar
            </Button>
            <Button type="button" variant="destructive" onClick={confirmRemove} disabled={deleteLine.isPending}>
              {deleteLine.isPending && <ArrowPathIcon className="h-4 w-4 animate-spin" />}
              {deleteLine.isPending ? 'Quitando…' : 'Quitar renglón'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
