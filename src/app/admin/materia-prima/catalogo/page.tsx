'use client';

// Materia Prima › Catálogo de insumos: las claves de materia prima y de
// empaque, con su unidad base (gramos, mililitros o piezas), si llevan
// caducidad y su mínimo. La unidad de una clave ya no se puede cambiar cuando
// tiene movimientos.

import { Suspense, useMemo, useState } from 'react';
import {
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  PlusIcon,
  RectangleStackIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  useCreateRawMaterial,
  useRawMaterialItems,
  useUpdateRawMaterial,
} from '@/hooks/useRawMaterials';
import {
  KIND_LABELS,
  UNIT_NAMES,
  captureUnits,
  formatQuantity,
  parseAmount,
  quantityProblem,
  rawErrorMessage,
  toBase,
} from '@/lib/raw-materials';
import type {
  RawMaterialItem,
  RawMaterialKind,
  RawMaterialUnit,
  RawSupplier,
} from '@/types/raw-materials';
import { RawMaterialsScreen, type RawScreenContext } from '@/components/raw-materials/RawMaterialsScreen';
import { KindBadge, Pill, QuantityField } from '@/components/raw-materials/RawBits';
import { RawSupplierPicker } from '@/components/raw-materials/RawPickers';

type Editing = { mode: 'create' } | { mode: 'edit'; item: RawMaterialItem };

export default function MateriaPrimaCatalogoPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Catálogo de insumos"
        subtitle="Claves de materia prima y de empaque, con su unidad y si llevan caducidad"
        icon={RectangleStackIcon}
        showWarehouse={false}
      >
        {(ctx) => <Catalogo ctx={ctx} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function Catalogo({ ctx }: { ctx: RawScreenContext }) {
  const { can } = ctx;
  const { get, getNumber, setParams } = useQueryFilters({
    kind: 'all',
    status: 'active',
    unidad: 'all',
    page: '1',
    limit: '50',
  });
  const kind = get('kind');
  const status = get('status') as 'active' | 'inactive' | 'all';
  const unitPendingOnly = get('unidad') === 'pendiente';
  const page = getNumber('page') || 1;
  const limit = getNumber('limit') || 50;

  const [searchInput, setSearchInput] = useState(get('search'));
  const search = useDebouncedValue(searchInput, 300);
  const [editing, setEditing] = useState<Editing | null>(null);

  const query = useMemo(
    () => ({
      search: search.trim() || undefined,
      kind: kind !== 'all' ? (kind as RawMaterialKind) : undefined,
      status,
      unitPending: unitPendingOnly ? ('true' as const) : undefined,
      page,
      limit,
    }),
    [search, kind, status, unitPendingOnly, page, limit],
  );
  const { data, isLoading, isFetching, error } = useRawMaterialItems(query);

  const columns: DataTableColumn<RawMaterialItem>[] = useMemo(
    () => [
      {
        key: 'code',
        header: 'Clave',
        render: (item) => (
          <div className="leading-tight">
            <span className="font-mono text-sm font-semibold text-gray-900">{item.code}</span>
            {item.legacyCode && item.legacyCode !== item.code && (
              <p className="text-xs text-gray-500">antes «{item.legacyCode}»</p>
            )}
          </div>
        ),
      },
      {
        key: 'name',
        header: 'Nombre',
        cellClassName: 'max-w-[420px]',
        render: (item) => (
          <div className="min-w-0">
            <p className="break-words text-sm text-gray-900">{item.name}</p>
            {item.notes && (
              <p className="truncate text-xs text-gray-500" title={item.notes}>
                {item.notes}
              </p>
            )}
          </div>
        ),
      },
      { key: 'kind', header: 'Tipo', render: (item) => <KindBadge kind={item.kind} /> },
      {
        key: 'unit',
        header: 'Se lleva en',
        render: (item) => (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-gray-900">{UNIT_NAMES[item.unit]}</span>
            {!item.unitConfirmed && <Pill tone="notice">Por confirmar</Pill>}
          </div>
        ),
      },
      {
        key: 'expiration',
        header: 'Caducidad',
        render: (item) =>
          item.tracksExpiration ? (
            <span className="text-sm text-gray-900">En cada lote</span>
          ) : (
            <span className="text-sm text-gray-400">No lleva</span>
          ),
      },
      {
        key: 'min',
        header: 'Mínimo',
        headerClassName: 'text-right',
        cellClassName: 'text-right text-sm tabular-nums text-gray-700',
        render: (item) =>
          item.minStock === null ? <span className="text-gray-300">—</span> : formatQuantity(item.minStock, item.unit),
      },
      {
        key: 'supplier',
        header: 'Proveedor habitual',
        cellClassName: 'max-w-[220px] truncate text-sm text-gray-700',
        render: (item) => item.defaultSupplierName ?? <span className="text-gray-300">—</span>,
      },
      {
        key: 'status',
        header: 'Estado',
        render: (item) => (item.isActive ? <Pill tone="ok">Activo</Pill> : <Pill tone="muted">Inactivo</Pill>),
      },
      ...(can.manage
        ? [
            {
              key: 'actions',
              header: '',
              headerClassName: 'text-right',
              cellClassName: 'text-right',
              render: (item: RawMaterialItem) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  title="Editar"
                  aria-label={`Editar ${item.code}`}
                  onClick={() => setEditing({ mode: 'edit', item })}
                >
                  <PencilSquareIcon className="h-4 w-4" />
                </Button>
              ),
            } satisfies DataTableColumn<RawMaterialItem>,
          ]
        : []),
    ],
    [can.manage],
  );

  return (
    <div className="space-y-6">
      {data && data.unitPending > 0 && (
        <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <p className="text-sm text-amber-900">
              <span className="font-semibold">
                {data.unitPending.toLocaleString('es-MX')}{' '}
                {data.unitPending === 1 ? 'clave tiene' : 'claves tienen'} la unidad por confirmar.
              </span>{' '}
              Revísalas antes del primer inventario: la unidad ya no se puede cambiar cuando la clave tiene
              movimientos.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 bg-white"
            onClick={() => setParams({ unidad: unitPendingOnly ? 'all' : 'pendiente', page: null })}
          >
            {unitPendingOnly ? 'Ver todas las claves' : 'Ver solo esas'}
          </Button>
        </div>
      )}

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
                { value: 'raw_material', label: KIND_LABELS.raw_material },
                { value: 'packaging', label: KIND_LABELS.packaging },
              ]}
              value={kind}
              onChange={(val) => setParams({ kind: val, page: null })}
              allLabel="Todos los tipos"
              allValue="all"
              className="lg:w-[210px]"
            />
            <SearchableSelect
              aria-label="Estado"
              options={[
                { value: 'active', label: 'Activos' },
                { value: 'inactive', label: 'Inactivos' },
              ]}
              value={status}
              onChange={(val) => setParams({ status: val, page: null })}
              allLabel="Activos e inactivos"
              allValue="all"
              className="lg:w-[200px]"
            />
            {can.manage && (
              <Button type="button" onClick={() => setEditing({ mode: 'create' })}>
                <PlusIcon className="h-5 w-5" />
                Nuevo insumo
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            {rawErrorMessage(error, 'No se pudo cargar el catálogo.')}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable<RawMaterialItem>
                columns={columns}
                data={data?.items ?? []}
                getRowKey={(item) => item.id}
                isLoading={isLoading}
                loadingRows={10}
                minWidthClassName="min-w-[1080px]"
                emptyState={
                  <div className="px-6 py-12 text-center">
                    <RectangleStackIcon className="mx-auto mb-4 h-14 w-14 text-gray-300" />
                    <h3 className="mb-1 text-lg font-bold text-gray-900">Ninguna clave coincide</h3>
                    <p className="text-sm text-gray-500">Cambia la búsqueda o los filtros.</p>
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
            pageSizeOptions={[25, 50, 100, 200]}
          />
        </>
      )}

      {editing && <ItemDialog editing={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function initialCaptureUnit(unit: RawMaterialUnit, base: number | null): string {
  const units = captureUnits(unit);
  // Un mínimo que no es múltiplo exacto de mil se muestra en la unidad base.
  if (base !== null && units.length > 1 && (base < 1000 || base % 1000 !== 0)) return units[1].value;
  return units[0].value;
}

function ItemDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const current = editing.mode === 'edit' ? editing.item : null;
  const createItem = useCreateRawMaterial();
  const updateItem = useUpdateRawMaterial();
  const pending = createItem.isPending || updateItem.isPending;

  const [code, setCode] = useState(current?.code ?? '');
  const [name, setName] = useState(current?.name ?? '');
  const [kind, setKind] = useState<RawMaterialKind>(current?.kind ?? 'raw_material');
  const [unit, setUnit] = useState<RawMaterialUnit>(current?.unit ?? 'g');
  const [unitConfirmed, setUnitConfirmed] = useState(current?.unitConfirmed ?? true);
  const [tracksExpiration, setTracksExpiration] = useState(current?.tracksExpiration ?? true);
  const [minUnit, setMinUnit] = useState(() => initialCaptureUnit(current?.unit ?? 'g', current?.minStock ?? null));
  const [minText, setMinText] = useState(() => {
    if (!current || current.minStock === null) return '';
    const factor = captureUnits(current.unit).find((u) => u.value === initialCaptureUnit(current.unit, current.minStock))?.factor ?? 1;
    return String(current.minStock / factor);
  });
  const [supplier, setSupplier] = useState<RawSupplier | null>(
    current?.defaultSupplierId
      ? {
          id: current.defaultSupplierId,
          code: '',
          name: current.defaultSupplierName ?? 'Proveedor',
          tradeName: null,
          rfc: null,
          supplierType: null,
          currencyCode: null,
          notes: null,
          isActive: true,
        }
      : null,
  );
  const [notes, setNotes] = useState(current?.notes ?? '');
  const [isActive, setIsActive] = useState(current?.isActive ?? true);

  const unitLocked = !!current?.hasMovements;
  const units = captureUnits(unit);
  const minFactor = units.find((u) => u.value === minUnit)?.factor ?? units[0].factor;
  const minAmount = minText.trim() === '' ? null : parseAmount(minText);
  const minBase = minAmount === null ? null : toBase(minAmount, minFactor);
  const minProblem =
    minText.trim() === ''
      ? null
      : minAmount === null
        ? 'Escribe solo el número.'
        : quantityProblem(minBase, unit, true);

  const codeOk = current !== null || code.trim().length >= 2;
  const nameOk = name.trim().length >= 2;
  const canSave = codeOk && nameOk && !minProblem && !pending;

  const changeUnit = (next: RawMaterialUnit) => {
    setUnit(next);
    setMinUnit(captureUnits(next)[0].value);
    // Al elegir la unidad a mano se da por confirmada.
    setUnitConfirmed(true);
  };

  const changeKind = (next: RawMaterialKind) => {
    setKind(next);
    // Alta: la materia prima lleva caducidad por omisión; el empaque no.
    if (!current) setTracksExpiration(next === 'raw_material');
  };

  const save = async () => {
    try {
      if (current) {
        const saved = await updateItem.mutateAsync({
          id: current.id,
          dto: {
            name: name.trim(),
            kind,
            ...(unitLocked ? {} : { unit }),
            unitConfirmed,
            tracksExpiration,
            minStock: minBase,
            defaultSupplierId: supplier?.id ?? null,
            notes: notes.trim() || null,
            isActive,
          },
        });
        toast.success(`${saved.code} actualizado`);
      } else {
        const saved = await createItem.mutateAsync({
          code: code.trim(),
          name: name.trim(),
          kind,
          unit,
          tracksExpiration,
          minStock: minBase,
          defaultSupplierId: supplier?.id ?? null,
          notes: notes.trim() || null,
        });
        toast.success(`Insumo ${saved.code} dado de alta`);
      }
      onClose();
    } catch (err) {
      toast.error(rawErrorMessage(err, current ? 'No se pudo guardar el insumo' : 'No se pudo dar de alta el insumo'));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{current ? `Editar ${current.code}` : 'Nuevo insumo'}</DialogTitle>
          <DialogDescription>
            Los insumos solo sirven para producir: no aparecen en la caja, en la tienda ni en los reportes de venta.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          {!current && (
            <div className="space-y-1.5">
              <Label htmlFor="mp-item-code">Clave</Label>
              <Input
                id="mp-item-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                maxLength={30}
                placeholder="MP1500"
                autoComplete="off"
                className="font-mono"
              />
              <p className="text-xs text-gray-500">En mayúsculas y sin espacios. No se puede cambiar después.</p>
            </div>
          )}
          <div className={current ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
            <Label htmlFor="mp-item-name">Nombre</Label>
            <Input id="mp-item-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mp-item-kind">Tipo</Label>
            <Select value={kind} onValueChange={(v) => changeKind(v as RawMaterialKind)}>
              <SelectTrigger id="mp-item-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="raw_material">{KIND_LABELS.raw_material}</SelectItem>
                <SelectItem value="packaging">{KIND_LABELS.packaging}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-item-unit">Se lleva en</Label>
            <Select value={unit} onValueChange={(v) => changeUnit(v as RawMaterialUnit)} disabled={unitLocked}>
              <SelectTrigger id="mp-item-unit" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="g">Gramos (se captura en kg o g)</SelectItem>
                <SelectItem value="ml">Mililitros (se captura en L o ml)</SelectItem>
                <SelectItem value="pza">Piezas</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-gray-500">
              {unitLocked
                ? 'Esta clave ya tiene movimientos: su unidad ya no se puede cambiar.'
                : 'Elige bien: cuando la clave tenga movimientos ya no se podrá cambiar.'}
            </p>
          </div>

          {current && !current.unitConfirmed && (
            <label className="flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 sm:col-span-2">
              <Switch checked={unitConfirmed} onCheckedChange={setUnitConfirmed} aria-label="Unidad confirmada" />
              <span className="text-sm text-amber-900">
                <span className="font-semibold">La unidad es la correcta.</span> Se dedujo del sistema anterior;
                enciéndelo cuando Materia Prima la haya revisado.
              </span>
            </label>
          )}

          <label className="flex items-start gap-3 rounded-md border border-border p-3 sm:col-span-2">
            <Switch checked={tracksExpiration} onCheckedChange={setTracksExpiration} aria-label="Lleva caducidad" />
            <span className="text-sm text-gray-700">
              <span className="font-semibold text-gray-900">Lleva caducidad.</span> Cada lote que entre debe traer su
              número de lote y su fecha de caducidad.
            </span>
          </label>

          <div className="space-y-1.5">
            <Label htmlFor="mp-item-min">Mínimo en almacén (opcional)</Label>
            <QuantityField
              id="mp-item-min"
              unit={unit}
              value={minText}
              captureUnit={minUnit}
              onValueChange={setMinText}
              onCaptureUnitChange={setMinUnit}
              invalid={!!minProblem}
              placeholder="Sin mínimo"
            />
            {minProblem ? (
              <p className="text-xs text-red-700">{minProblem}</p>
            ) : (
              <p className="text-xs text-gray-500">Por debajo de esto, Existencias la marca «Bajo el mínimo».</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-item-supplier">Proveedor habitual (opcional)</Label>
            <RawSupplierPicker id="mp-item-supplier" value={supplier} onChange={setSupplier} clearable />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="mp-item-notes">Notas (opcional)</Label>
            <Textarea
              id="mp-item-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
              rows={2}
            />
          </div>

          {current && (
            <label className="flex items-start gap-3 rounded-md border border-border p-3 sm:col-span-2">
              <Switch checked={isActive} onCheckedChange={setIsActive} aria-label="Activo" />
              <span className="text-sm text-gray-700">
                <span className="font-semibold text-gray-900">Activo.</span> Una clave inactiva ya no se puede elegir
                en entradas ni salidas; su existencia y su historial se conservan.
              </span>
            </label>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Cerrar
          </Button>
          <Button type="button" onClick={save} disabled={!canSave}>
            {pending ? 'Guardando…' : current ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
