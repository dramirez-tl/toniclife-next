'use client';

// Materia Prima › Traspasos: envíos de insumos entre almacenes de materia
// prima. La existencia sale del origen al enviar («en camino») y entra al
// destino cuando lo reciben; lo que falte queda a la vista en el traspaso.

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRightIcon,
  ArrowsRightLeftIcon,
  PlusIcon,
  TruckIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, DataTablePagination, type DataTableColumn } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { useRawTransfers } from '@/hooks/useRawMaterials';
import { formatDay, rawErrorMessage } from '@/lib/raw-materials';
import type { RawTransferListRow, RawTransferStatus } from '@/types/raw-materials';
import {
  RAW_BASE,
  RawMaterialsScreen,
  type RawScreenContext,
} from '@/components/raw-materials/RawMaterialsScreen';
import { StatTile } from '@/components/raw-materials/RawBits';
import { TransferDetailDialog, TransferStatusPill } from '@/components/raw-materials/TransferDetailDialog';

const STATUS_OPTIONS: Array<{ value: RawTransferStatus; label: string }> = [
  { value: 'in_transit', label: 'En camino' },
  { value: 'received', label: 'Recibidos' },
  { value: 'cancelled', label: 'Cancelados' },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const formatNumber = (n: number) => n.toLocaleString('es-MX');

export default function MateriaPrimaTraspasosPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Traspasos de materia prima"
        subtitle="Envíos entre almacenes de materia prima (por ejemplo, Irapuato ↔ Tulsa)"
        icon={ArrowsRightLeftIcon}
        actions={(ctx) =>
          ctx.can.move ? (
            <Link href={`${RAW_BASE}/traspasos/nuevo`}>
              <Button type="button" variant="secondary">
                <PlusIcon className="h-5 w-5" />
                Nuevo traspaso
              </Button>
            </Link>
          ) : null
        }
      >
        {(ctx) => <Traspasos ctx={ctx} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function Traspasos({ ctx }: { ctx: RawScreenContext }) {
  const { warehouse, can } = ctx;
  const { get, getNumber, setParams } = useQueryFilters({
    status: 'all',
    page: '1',
    limit: '20',
  });
  const status = get('status');
  const page = getNumber('page') || 1;
  const limit = getNumber('limit') || 20;

  // Un enlace con ?traspaso=<id> abre ese traspaso al cargar.
  const [openId, setOpenId] = useState<string | null>(() => {
    const fromUrl = get('traspaso');
    return UUID.test(fromUrl) ? fromUrl : null;
  });

  const query = useMemo(
    () => ({
      warehouseId: warehouse.id,
      status: status !== 'all' ? (status as RawTransferStatus) : undefined,
      page,
      limit,
    }),
    [warehouse.id, status, page, limit],
  );
  const { data, isLoading, isFetching, error } = useRawTransfers(query);

  const columns: DataTableColumn<RawTransferListRow>[] = useMemo(() => {
    const place = (id: string, name: string) => (
      <span className="min-w-0">
        <span className="font-medium text-gray-900">{name}</span>
        {id === warehouse.id && <span className="block text-xs text-gray-500">este almacén</span>}
      </span>
    );
    return [
      {
        key: 'folio',
        header: 'Folio',
        render: (row) => <span className="font-mono font-semibold text-primary">{row.folio}</span>,
      },
      {
        key: 'route',
        header: 'Sale de → Llega a',
        render: (row) => (
          <div className="flex items-start gap-2">
            {place(row.originWarehouseId, row.originName)}
            <ArrowRightIcon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
            {place(row.destinationWarehouseId, row.destinationName)}
          </div>
        ),
      },
      {
        key: 'shippedOn',
        header: 'Enviado',
        cellClassName: 'text-sm text-gray-700 whitespace-nowrap',
        render: (row) => formatDay(row.shippedOn),
      },
      {
        key: 'receivedOn',
        header: 'Recibido',
        cellClassName: 'text-sm text-gray-700 whitespace-nowrap',
        render: (row) => (row.receivedOn ? formatDay(row.receivedOn) : <span className="text-gray-300">—</span>),
      },
      {
        key: 'lines',
        header: 'Partidas',
        headerClassName: 'text-center',
        cellClassName: 'text-center tabular-nums',
        render: (row) => row.lines,
      },
      {
        key: 'status',
        header: 'Estado',
        render: (row) => <TransferStatusPill status={row.status} hasShortage={row.hasShortage} />,
      },
      {
        key: 'createdBy',
        header: 'Capturó',
        cellClassName: 'text-sm text-gray-600',
        render: (row) => row.createdByName ?? <span className="text-gray-300">—</span>,
      },
    ];
  }, [warehouse.id]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="En camino"
          value={data ? formatNumber(data.inTransit) : '—'}
          hint="Enviados que todavía no se reciben"
          icon={TruckIcon}
          tone={data && data.inTransit > 0 ? 'warning' : 'neutral'}
          active={status === 'in_transit'}
          onClick={() => setParams({ status: status === 'in_transit' ? 'all' : 'in_transit', page: null })}
        />
      </div>

      <Card className="py-0">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-sm text-gray-600">
              Traspasos que salen de <span className="font-semibold text-gray-900">{warehouse.name}</span> o llegan a
              él. Los que van en camino salen primero.
            </p>
            <SearchableSelect
              aria-label="Estado del traspaso"
              options={STATUS_OPTIONS}
              value={status}
              onChange={(val) => setParams({ status: val, page: null })}
              allLabel="Todos los estados"
              allValue="all"
              className="lg:w-[220px]"
            />
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <CardContent className="p-6 text-sm text-red-700">
            {rawErrorMessage(error, 'No se pudieron cargar los traspasos.')}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable<RawTransferListRow>
                columns={columns}
                data={data?.items ?? []}
                getRowKey={(row) => row.id}
                isLoading={isLoading}
                loadingRows={8}
                minWidthClassName="min-w-[900px]"
                rowClassName="cursor-pointer border-b border-border transition-colors hover:bg-muted/50"
                onRowClick={(row) => setOpenId(row.id)}
                emptyState={<EmptyTransfers filtered={status !== 'all'} canMove={can.move} />}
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
            pageSizeOptions={[10, 20, 50, 100]}
          />
        </>
      )}

      <TransferDetailDialog
        transferId={openId}
        onClose={() => setOpenId(null)}
        currentWarehouseId={warehouse.id}
        today={ctx.today}
        canMove={can.move}
      />
    </div>
  );
}

function EmptyTransfers({ filtered, canMove }: { filtered: boolean; canMove: boolean }) {
  return (
    <div className="px-6 py-12 text-center">
      <ArrowsRightLeftIcon className="mx-auto mb-4 h-14 w-14 text-gray-300" />
      <h3 className="mb-1 text-lg font-bold text-gray-900">
        {filtered ? 'No hay traspasos con ese estado' : 'Este almacén todavía no tiene traspasos'}
      </h3>
      <p className="mx-auto max-w-[60ch] text-sm text-gray-500">
        {filtered
          ? 'Elige «Todos los estados» para ver los demás.'
          : 'Un traspaso manda materia prima a otro almacén: sale de aquí al enviarlo y entra allá cuando lo reciben.'}
      </p>
      {!filtered && canMove && (
        <div className="mt-5 flex justify-center">
          <Link href={`${RAW_BASE}/traspasos/nuevo`}>
            <Button type="button">
              <PlusIcon className="h-5 w-5" />
              Nuevo traspaso
            </Button>
          </Link>
        </div>
      )}
    </div>
  );
}
