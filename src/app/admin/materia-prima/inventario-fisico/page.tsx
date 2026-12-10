'use client';

// Materia Prima › Inventario físico: los conteos del almacén elegido. Aquí se
// abre un inventario (completo o parcial) y se baja la plantilla de Excel; la
// captura, la revisión de diferencias y el aplicar viven en la ficha.

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronRightIcon,
  ClipboardDocumentCheckIcon,
  PencilSquareIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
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
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { useCreateRawCount, useRawCounts, useRawStock } from '@/hooks/useRawMaterials';
import { formatDay, formatInstant, isIsoDay, rawErrorMessage } from '@/lib/raw-materials';
import type { RawCountListRow, RawCountScope, RawCountStatus } from '@/types/raw-materials';
import { RawMaterialsScreen, type RawScreenContext } from '@/components/raw-materials/RawMaterialsScreen';
import {
  COUNTS_PATH,
  COUNT_SCOPE_EFFECT,
  COUNT_SCOPE_LABELS,
  CountStatusPill,
  CountTemplateButtons,
  useDraftCount,
} from '@/components/raw-materials/CountBits';

const STATUS_OPTIONS: Array<{ value: RawCountStatus; label: string }> = [
  { value: 'draft', label: 'En captura' },
  { value: 'applied', label: 'Aplicados' },
  { value: 'cancelled', label: 'Cancelados' },
];

export default function InventarioFisicoPage() {
  const [createOpen, setCreateOpen] = useState(false);
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Inventario físico"
        subtitle="Cuenta el almacén y ajusta las existencias a lo que realmente hay"
        icon={ClipboardDocumentCheckIcon}
        actions={(ctx) => <HeaderActions ctx={ctx} onNew={() => setCreateOpen(true)} />}
      >
        {(ctx) => (
          <>
            <CountsList ctx={ctx} onNew={() => setCreateOpen(true)} />
            {/* key: al cambiar de almacén el diálogo empieza en limpio. */}
            {createOpen && (
              <NewCountDialog key={ctx.warehouse.id} ctx={ctx} onClose={() => setCreateOpen(false)} />
            )}
          </>
        )}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function HeaderActions({ ctx, onNew }: { ctx: RawScreenContext; onNew: () => void }) {
  const draft = useDraftCount(ctx.warehouse.id);
  if (draft) {
    return (
      <Link href={`${COUNTS_PATH}/${draft.id}`}>
        <Button type="button" variant="secondary">
          <PencilSquareIcon className="h-5 w-5" />
          Continuar captura
        </Button>
      </Link>
    );
  }
  if (!ctx.can.move || draft === undefined) return null;
  return (
    <Button type="button" variant="secondary" onClick={onNew}>
      <PlusIcon className="h-5 w-5" />
      Nuevo inventario
    </Button>
  );
}

function CountsList({ ctx, onNew }: { ctx: RawScreenContext; onNew: () => void }) {
  const { warehouse, can } = ctx;
  const router = useRouter();
  const { get, getNumber, setParams } = useQueryFilters({ status: 'all', page: '1', limit: '20' });
  const status = get('status');
  const page = getNumber('page') || 1;
  const limit = getNumber('limit') || 20;

  const query = useMemo(
    () => ({
      warehouseId: warehouse.id,
      status: status !== 'all' ? (status as RawCountStatus) : undefined,
      page,
      limit,
    }),
    [warehouse.id, status, page, limit],
  );
  const { data, isLoading, isFetching, error } = useRawCounts(query);
  const draft = useDraftCount(warehouse.id);

  const columns: DataTableColumn<RawCountListRow>[] = useMemo(
    () => [
      {
        key: 'folio',
        header: 'Folio',
        render: (row) => (
          <Link
            href={`${COUNTS_PATH}/${row.id}`}
            className="font-mono font-semibold text-primary underline-offset-2 hover:underline"
          >
            {row.folio}
          </Link>
        ),
      },
      {
        key: 'countedOn',
        header: 'Fecha del conteo',
        cellClassName: 'text-sm text-gray-700',
        render: (row) => formatDay(row.countedOn),
      },
      {
        key: 'scope',
        header: 'Alcance',
        render: (row) => (
          <span className="text-sm text-gray-900" title={COUNT_SCOPE_EFFECT[row.scope]}>
            {COUNT_SCOPE_LABELS[row.scope]}
          </span>
        ),
      },
      {
        key: 'lines',
        header: 'Renglones',
        headerClassName: 'text-right',
        cellClassName: 'text-right tabular-nums',
        render: (row) => row.lines.toLocaleString('es-MX'),
      },
      {
        key: 'status',
        header: 'Estado',
        render: (row) => <CountStatusPill status={row.status} />,
      },
      {
        key: 'createdBy',
        header: 'Capturó',
        cellClassName: 'text-sm text-gray-700',
        render: (row) => (
          <div>
            <p>{row.createdByName ?? <span className="text-gray-300">—</span>}</p>
            <p className="text-xs text-gray-500">{formatInstant(row.createdAt)}</p>
          </div>
        ),
      },
      {
        key: 'appliedBy',
        header: 'Aplicó',
        cellClassName: 'text-sm text-gray-700',
        render: (row) =>
          row.appliedAt ? (
            <div>
              <p>{row.appliedByName ?? 'Sin nombre'}</p>
              <p className="text-xs text-gray-500">{formatInstant(row.appliedAt)}</p>
            </div>
          ) : (
            <span className="text-gray-300">—</span>
          ),
      },
      {
        key: 'open',
        header: '',
        cellClassName: 'text-right',
        render: () => <ChevronRightIcon className="ml-auto h-4 w-4 text-gray-400" />,
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      {draft && (
        <Card className="border-sky-300 bg-sky-50 py-0">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-sky-900">
                Hay un inventario en captura en este almacén:{' '}
                <span className="font-mono">{draft.folio}</span>
              </p>
              <p className="text-sm text-sky-900/80">
                {COUNT_SCOPE_LABELS[draft.scope]} · conteo del {formatDay(draft.countedOn)} ·{' '}
                {draft.lines.toLocaleString('es-MX')} {draft.lines === 1 ? 'renglón capturado' : 'renglones capturados'}
                {draft.createdByName ? ` · lo abrió ${draft.createdByName}` : ''}. Mientras siga en captura no se puede
                abrir otro.
              </p>
            </div>
            <Link href={`${COUNTS_PATH}/${draft.id}`} className="shrink-0">
              <Button type="button">
                <PencilSquareIcon className="h-5 w-5" />
                Continuar captura
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      <Card className="py-0">
        <CardContent className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0 text-sm text-gray-700">
            <p className="font-semibold text-gray-900">Cómo se hace un inventario</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-5">
              <li>Baja la plantilla de Excel y cuenta el almacén, lote por lote.</li>
              <li>Abre un inventario y sube la plantilla llena (o captura los renglones en pantalla).</li>
              <li>
                Revisa las diferencias contra el sistema y aplícalo. Aplicar ajusta las existencias y no se puede
                deshacer.
              </li>
            </ol>
            <p className="mt-2 text-xs text-gray-500">
              Para el primer inventario usa la plantilla con todo el catálogo: trae un renglón en blanco por cada
              clave.
            </p>
          </div>
          <CountTemplateButtons warehouseId={warehouse.id} />
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Inventarios de {warehouse.name}</h2>
        <SearchableSelect
          aria-label="Estado del inventario"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(val) => setParams({ status: val, page: null })}
          allLabel="Todos los estados"
          allValue="all"
          className="sm:w-[210px]"
        />
      </div>

      {error ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            {rawErrorMessage(error, 'No se pudieron cargar los inventarios.')}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable<RawCountListRow>
                columns={columns}
                data={data?.items ?? []}
                getRowKey={(row) => row.id}
                isLoading={isLoading}
                loadingRows={6}
                minWidthClassName="min-w-[860px]"
                rowClassName={(row) =>
                  cn(
                    'cursor-pointer border-b border-border transition-colors hover:bg-muted/50',
                    row.status === 'draft' && 'bg-sky-50/60',
                  )
                }
                onRowClick={(row) => router.push(`${COUNTS_PATH}/${row.id}`)}
                emptyState={
                  <div className="px-6 py-12 text-center">
                    <ClipboardDocumentCheckIcon className="mx-auto mb-4 h-14 w-14 text-gray-300" />
                    <h3 className="mb-1 text-lg font-bold text-gray-900">
                      {status === 'all'
                        ? 'Este almacén todavía no tiene inventarios'
                        : 'No hay inventarios con ese estado'}
                    </h3>
                    <p className="mx-auto max-w-[60ch] text-sm text-gray-500">
                      {status === 'all'
                        ? 'Con el primer inventario se carga la existencia real del almacén: lo que se contó queda como la existencia de cada lote.'
                        : 'Cambia el filtro para ver los demás.'}
                    </p>
                    {status === 'all' && can.move && draft === null && (
                      <Button type="button" className="mt-5" onClick={onNew}>
                        <PlusIcon className="h-5 w-5" />
                        Nuevo inventario
                      </Button>
                    )}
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
            pageSizeOptions={[10, 20, 50]}
          />
        </>
      )}
    </div>
  );
}

function NewCountDialog({ ctx, onClose }: { ctx: RawScreenContext; onClose: () => void }) {
  const { warehouse, today } = ctx;
  const router = useRouter();
  const createCount = useCreateRawCount();
  // ¿El almacén está vacío? Entonces es el primer inventario y se sugiere «Completo».
  const { data: stock } = useRawStock({ warehouseId: warehouse.id, filter: 'with_stock', page: 1, limit: 1 });
  const isFirst = stock ? stock.summary.lotsWithStock === 0 : false;

  const [chosenScope, setChosenScope] = useState<RawCountScope | null>(null);
  const [countedOn, setCountedOn] = useState(today);
  const [notes, setNotes] = useState('');

  const scope: RawCountScope | null = chosenScope ?? (isFirst ? 'full' : null);
  const dateProblem = !isIsoDay(countedOn)
    ? 'Elige la fecha en que se contó.'
    : countedOn > today
      ? 'La fecha del conteo no puede ser posterior a hoy.'
      : null;
  const canCreate = scope !== null && !dateProblem && !createCount.isPending;

  const create = async () => {
    if (!scope || dateProblem) return;
    try {
      const count = await createCount.mutateAsync({
        warehouseId: warehouse.id,
        scope,
        countedOn,
        notes: notes.trim() || undefined,
      });
      toast.success(`Inventario ${count.folio} abierto. Ya puedes capturar lo contado.`);
      router.push(`${COUNTS_PATH}/${count.id}`);
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo abrir el inventario'));
    }
  };

  const option = (value: RawCountScope, title: string) => (
    <label
      htmlFor={`mp-count-scope-${value}`}
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors',
        scope === value ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50',
      )}
    >
      <RadioGroupItem id={`mp-count-scope-${value}`} value={value} className="mt-1" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="block text-sm text-gray-600">{COUNT_SCOPE_EFFECT[value]}</span>
      </span>
    </label>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !createCount.isPending && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nuevo inventario físico</DialogTitle>
          <DialogDescription>
            {warehouse.name}. Abrirlo no mueve existencias: primero se captura y se revisa, y hasta el final se
            aplica.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-900">¿Qué se contó?</p>
          <RadioGroup
            value={scope ?? ''}
            onValueChange={(value) => setChosenScope(value as RawCountScope)}
            aria-label="Alcance del inventario"
            className="gap-2"
          >
            {option('full', 'Inventario completo')}
            {option('partial', 'Inventario parcial')}
          </RadioGroup>
          {isFirst && (
            <p className="text-xs text-gray-500">
              Este almacén todavía no tiene existencias: es su primer inventario y cualquiera de los dos sirve. Se
              sugiere el completo.
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label htmlFor="mp-count-date">Fecha del conteo</Label>
            <Input
              id="mp-count-date"
              type="date"
              value={countedOn}
              max={today}
              onChange={(e) => setCountedOn(e.target.value)}
              aria-invalid={dateProblem ? true : undefined}
            />
            {dateProblem && <p className="text-xs text-red-700">{dateProblem}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-count-notes">Notas (opcional)</Label>
            <Textarea
              id="mp-count-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
              rows={2}
              placeholder="Por ejemplo: inventario de cierre de año"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={createCount.isPending}>
            Cerrar
          </Button>
          <Button type="button" onClick={create} disabled={!canCreate}>
            {createCount.isPending ? 'Abriendo…' : 'Abrir inventario'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
