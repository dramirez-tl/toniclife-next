'use client';

// Materia Prima › Proveedores: a quién se le compra la materia prima y el
// empaque. El código (PROV-0001…) lo asigna el sistema. Una entrada por compra
// siempre pide proveedor.

import { Suspense, useMemo, useState } from 'react';
import { MagnifyingGlassIcon, PencilSquareIcon, PlusIcon, TruckIcon } from '@heroicons/react/24/outline';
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
import { useCreateRawSupplier, useRawSuppliers, useUpdateRawSupplier } from '@/hooks/useRawMaterials';
import { SUPPLIER_TYPE_LABELS, rawErrorMessage } from '@/lib/raw-materials';
import type { RawSupplier, RawSupplierType } from '@/types/raw-materials';
import { RawMaterialsScreen, type RawScreenContext } from '@/components/raw-materials/RawMaterialsScreen';
import { Pill } from '@/components/raw-materials/RawBits';

type Editing = { mode: 'create' } | { mode: 'edit'; supplier: RawSupplier };

const NONE = 'none';
const SUPPLIER_TYPES = Object.keys(SUPPLIER_TYPE_LABELS) as RawSupplierType[];

export default function MateriaPrimaProveedoresPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Proveedores"
        subtitle="A quién se le compra la materia prima y el empaque"
        icon={TruckIcon}
        showWarehouse={false}
      >
        {(ctx) => <Proveedores ctx={ctx} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function Proveedores({ ctx }: { ctx: RawScreenContext }) {
  const { can } = ctx;
  const { get, getNumber, setParams } = useQueryFilters({ status: 'active', page: '1', limit: '50' });
  const status = get('status') as 'active' | 'inactive' | 'all';
  const page = getNumber('page') || 1;
  const limit = getNumber('limit') || 50;

  const [searchInput, setSearchInput] = useState(get('search'));
  const search = useDebouncedValue(searchInput, 300);
  const [editing, setEditing] = useState<Editing | null>(null);

  const query = useMemo(
    () => ({ search: search.trim() || undefined, status, page, limit }),
    [search, status, page, limit],
  );
  const { data, isLoading, isFetching, error } = useRawSuppliers(query);

  const columns: DataTableColumn<RawSupplier>[] = useMemo(
    () => [
      {
        key: 'code',
        header: 'Código',
        render: (s) => <span className="font-mono text-sm font-semibold text-gray-900">{s.code}</span>,
      },
      {
        key: 'name',
        header: 'Proveedor',
        cellClassName: 'max-w-[420px]',
        render: (s) => (
          <div className="min-w-0">
            <p className="break-words text-sm text-gray-900">{s.name}</p>
            {s.tradeName && <p className="truncate text-xs text-gray-500">{s.tradeName}</p>}
          </div>
        ),
      },
      {
        key: 'rfc',
        header: 'RFC',
        render: (s) =>
          s.rfc ? <span className="font-mono text-sm text-gray-700">{s.rfc}</span> : <span className="text-gray-300">—</span>,
      },
      {
        key: 'type',
        header: 'Qué surte',
        cellClassName: 'text-sm text-gray-700',
        render: (s) =>
          s.supplierType ? (SUPPLIER_TYPE_LABELS[s.supplierType] ?? s.supplierType) : <span className="text-gray-300">—</span>,
      },
      {
        key: 'currency',
        header: 'Moneda',
        cellClassName: 'text-sm text-gray-700',
        render: (s) => s.currencyCode ?? <span className="text-gray-300">—</span>,
      },
      {
        key: 'notes',
        header: 'Notas',
        cellClassName: 'max-w-[260px] truncate text-sm text-gray-600',
        render: (s) => (s.notes ? <span title={s.notes}>{s.notes}</span> : <span className="text-gray-300">—</span>),
      },
      {
        key: 'status',
        header: 'Estado',
        render: (s) => (s.isActive ? <Pill tone="ok">Activo</Pill> : <Pill tone="muted">Inactivo</Pill>),
      },
      ...(can.manage
        ? [
            {
              key: 'actions',
              header: '',
              headerClassName: 'text-right',
              cellClassName: 'text-right',
              render: (s: RawSupplier) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  title="Editar"
                  aria-label={`Editar ${s.code}`}
                  onClick={() => setEditing({ mode: 'edit', supplier: s })}
                >
                  <PencilSquareIcon className="h-4 w-4" />
                </Button>
              ),
            } satisfies DataTableColumn<RawSupplier>,
          ]
        : []),
    ],
    [can.manage],
  );

  return (
    <div className="space-y-6">
      <Card className="py-0">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <Input
                type="search"
                aria-label="Buscar proveedor"
                placeholder="Buscar por nombre, razón social, RFC o código…"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setParams({ search: e.target.value, page: null });
                }}
                className="w-full pl-10"
              />
            </div>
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
                Nuevo proveedor
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            {rawErrorMessage(error, 'No se pudieron cargar los proveedores.')}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable<RawSupplier>
                columns={columns}
                data={data?.items ?? []}
                getRowKey={(s) => s.id}
                isLoading={isLoading}
                loadingRows={8}
                minWidthClassName="min-w-[980px]"
                emptyState={
                  <div className="px-6 py-12 text-center">
                    <TruckIcon className="mx-auto mb-4 h-14 w-14 text-gray-300" />
                    <h3 className="mb-1 text-lg font-bold text-gray-900">
                      {search.trim() || status !== 'active' ? 'Ningún proveedor coincide' : 'Todavía no hay proveedores'}
                    </h3>
                    <p className="mx-auto max-w-[60ch] text-sm text-gray-500">
                      {search.trim() || status !== 'active'
                        ? 'Cambia la búsqueda o el filtro.'
                        : 'Da de alta a los proveedores antes de capturar la primera entrada por compra: esa entrada siempre pide proveedor.'}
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
            pageSizeOptions={[25, 50, 100, 200]}
          />
        </>
      )}

      {editing && <SupplierDialog editing={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SupplierDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const current = editing.mode === 'edit' ? editing.supplier : null;
  const createSupplier = useCreateRawSupplier();
  const updateSupplier = useUpdateRawSupplier();
  const pending = createSupplier.isPending || updateSupplier.isPending;

  const [name, setName] = useState(current?.name ?? '');
  const [tradeName, setTradeName] = useState(current?.tradeName ?? '');
  const [rfc, setRfc] = useState(current?.rfc ?? '');
  const [supplierType, setSupplierType] = useState<string>(current?.supplierType ?? NONE);
  const [currencyCode, setCurrencyCode] = useState<string>(current?.currencyCode ?? NONE);
  const [notes, setNotes] = useState(current?.notes ?? '');
  const [isActive, setIsActive] = useState(current?.isActive ?? true);

  const rfcClean = rfc.trim().toUpperCase();
  const rfcProblem = rfcClean !== '' && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfcClean);
  const canSave = name.trim().length >= 2 && !rfcProblem && !pending;

  const save = async () => {
    const dto = {
      name: name.trim(),
      tradeName: tradeName.trim() || null,
      rfc: rfcClean || null,
      supplierType: supplierType === NONE ? null : (supplierType as RawSupplierType),
      currencyCode: currencyCode === NONE ? null : (currencyCode as 'MXN' | 'USD'),
      notes: notes.trim() || null,
    };
    try {
      if (current) {
        const saved = await updateSupplier.mutateAsync({ id: current.id, dto: { ...dto, isActive } });
        toast.success(`Proveedor ${saved.code} actualizado`);
      } else {
        const saved = await createSupplier.mutateAsync(dto);
        toast.success(`Proveedor dado de alta con el código ${saved.code}`);
      }
      onClose();
    } catch (err) {
      toast.error(rawErrorMessage(err, current ? 'No se pudo guardar el proveedor' : 'No se pudo dar de alta el proveedor'));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{current ? `Editar ${current.code}` : 'Nuevo proveedor'}</DialogTitle>
          <DialogDescription>
            {current ? 'El código no cambia.' : 'El código (PROV-…) lo asigna el sistema al guardar.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="mp-supplier-name">Razón social o nombre</Label>
            <Input id="mp-supplier-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={255} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-supplier-trade">Nombre comercial (opcional)</Label>
            <Input
              id="mp-supplier-trade"
              value={tradeName}
              onChange={(e) => setTradeName(e.target.value)}
              maxLength={255}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-supplier-rfc">RFC (opcional)</Label>
            <Input
              id="mp-supplier-rfc"
              value={rfc}
              onChange={(e) => setRfc(e.target.value.toUpperCase().replace(/\s+/g, ''))}
              maxLength={13}
              autoComplete="off"
              aria-invalid={rfcProblem || undefined}
              className="font-mono"
            />
            {rfcProblem && <p className="text-xs text-red-700">El RFC lleva 12 o 13 caracteres, sin guiones.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-supplier-type">Qué surte (opcional)</Label>
            <Select value={supplierType} onValueChange={setSupplierType}>
              <SelectTrigger id="mp-supplier-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sin especificar</SelectItem>
                {SUPPLIER_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {SUPPLIER_TYPE_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-supplier-currency">Moneda en que factura (opcional)</Label>
            <Select value={currencyCode} onValueChange={setCurrencyCode}>
              <SelectTrigger id="mp-supplier-currency" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sin especificar</SelectItem>
                <SelectItem value="MXN">Pesos (MXN)</SelectItem>
                <SelectItem value="USD">Dólares (USD)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="mp-supplier-notes">Notas (opcional)</Label>
            <Textarea
              id="mp-supplier-notes"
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
                <span className="font-semibold text-gray-900">Activo.</span> Un proveedor inactivo ya no se puede
                elegir en entradas nuevas; sus compras anteriores se conservan.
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
