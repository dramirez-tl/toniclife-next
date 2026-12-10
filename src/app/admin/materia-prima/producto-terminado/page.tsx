'use client';

// Materia Prima › Producto terminado: lo fabricado entra a la sucursal planta
// con una Entrada del módulo de Inventario y de ahí se traspasa al almacén con
// un Traspaso de Inventario. Esta pantalla SOLO consulta: explica el recorrido,
// muestra lo que hay en la planta y sus últimos documentos. La captura sigue
// en Inventario (sus pantallas no reciben la sucursal por la dirección, por
// eso aquí se dice cuál elegir).

import { Suspense, useMemo, type ComponentProps, type ReactNode } from 'react';
import Link from 'next/link';
import { useSelector } from 'react-redux';
import {
  ArrowsRightLeftIcon,
  ClipboardDocumentCheckIcon,
  CubeIcon,
  InboxArrowDownIcon,
  TruckIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable, type DataTableColumn } from '@/components/ui';
import { useFinishedGoods } from '@/hooks/useRawMaterials';
import { formatInstant, rawErrorMessage } from '@/lib/raw-materials';
import { inventoryService } from '@/services/inventory.service';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import type { BranchRef, FinishedGoodsView, PlantDocumentRow, PlantStockRow } from '@/types/raw-materials';
import { RawMaterialsScreen, type RawScreenContext } from '@/components/raw-materials/RawMaterialsScreen';
import { Pill, StatTile } from '@/components/raw-materials/RawBits';

const ENTRY_NEW = '/admin/inventario/entradas/nuevo';
const TRANSFER_NEW = '/admin/inventario/traspasos/nuevo';

type PillTone = ComponentProps<typeof Pill>['tone'];

const STATUS_TONE: Record<string, PillTone> = {
  draft: 'muted',
  pending_approval: 'warning',
  approved: 'info',
  applied: 'ok',
  rejected: 'danger',
  cancelled: 'muted',
};

// Los traspasos usan las etiquetas de Inventario tal cual (así dicen lo mismo
// aquí y en la pantalla a la que lleva el enlace). En una entrada «aprobada»
// no va «en tránsito», por eso lleva las suyas.
const ENTRY_STATUS: Record<string, string> = {
  draft: 'Borrador',
  pending_approval: 'Por aprobar',
  approved: 'Aprobada',
  applied: 'Aplicada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
};

const statusLabel = (doc: PlantDocumentRow) =>
  doc.kind === 'entry'
    ? (ENTRY_STATUS[doc.status] ?? inventoryService.getTransferStatusLabel(doc.status))
    : inventoryService.getTransferStatusLabel(doc.status);

const formatPieces = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3 });

/** «308 · Planta» con lo que traiga la sucursal (número, nombre o los dos). */
function branchLabel(branch: BranchRef | null): string {
  const code = branch?.code?.trim();
  const name = branch?.name?.trim();
  if (code && name) return `${code} · ${name}`;
  return name || code || '';
}

/** Mismo criterio que el candado de las pantallas de Inventario. */
function inventoryAccess(permissions: readonly string[], roles: readonly string[]) {
  const all =
    roles.includes('super_admin') ||
    permissions.includes('*') ||
    permissions.includes('*:*') ||
    permissions.includes('inventory:*');
  const read = all || permissions.includes('inventory:read');
  return { read, capture: all || (read && permissions.includes('inventory:create')) };
}

type InventoryAccess = ReturnType<typeof inventoryAccess>;

export default function MateriaPrimaProductoTerminadoPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Producto terminado"
        subtitle="Lo fabricado entra a la planta y de ahí se traspasa al almacén"
        icon={CubeIcon}
      >
        {(ctx) => <ProductoTerminado ctx={ctx} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function ProductoTerminado({ ctx }: { ctx: RawScreenContext }) {
  const permissions = useSelector(selectUserPermissions);
  const roles = useSelector(selectUserRoles);
  const access = useMemo(() => inventoryAccess(permissions, roles), [permissions, roles]);
  const { data, isLoading, error } = useFinishedGoods(ctx.warehouse.id);

  if (error) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-red-700">
          {rawErrorMessage(error, 'No se pudo cargar el producto terminado de la planta.')}
        </CardContent>
      </Card>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 w-full" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return <FinishedGoods view={data} access={access} />;
}

function FinishedGoods({ view, access }: { view: FinishedGoodsView; access: InventoryAccess }) {
  const plant = branchLabel(view.plant) || 'la planta';
  const warehouse = branchLabel(view.warehouse);

  const stockColumns: DataTableColumn<PlantStockRow>[] = useMemo(
    () => [
      {
        key: 'code',
        header: 'Clave',
        cellClassName: 'whitespace-nowrap',
        render: (row) => <span className="font-mono font-semibold text-gray-900">{row.code}</span>,
      },
      {
        key: 'name',
        header: 'Producto',
        cellClassName: 'text-sm text-gray-700',
        render: (row) => row.name,
      },
      {
        key: 'onHand',
        header: 'En la planta',
        headerClassName: 'text-right',
        cellClassName: 'text-right whitespace-nowrap',
        render: (row) => <Pieces value={row.onHand} strong />,
      },
      {
        key: 'inTransit',
        header: 'En camino al almacén',
        headerClassName: 'text-right',
        cellClassName: 'text-right whitespace-nowrap',
        render: (row) => (row.inTransit ? <Pieces value={row.inTransit} /> : <span className="text-gray-300">—</span>),
      },
    ],
    [],
  );

  const documentColumns: DataTableColumn<PlantDocumentRow>[] = useMemo(
    () => [
      {
        key: 'number',
        header: 'Número',
        cellClassName: 'whitespace-nowrap',
        render: (doc) =>
          access.read ? (
            <Link
              href={`/admin/inventario/${doc.kind === 'entry' ? 'entradas' : 'traspasos'}/${doc.id}`}
              className="font-mono font-semibold text-primary underline-offset-2 hover:underline"
            >
              {doc.number}
            </Link>
          ) : (
            <span className="font-mono font-semibold text-gray-900">{doc.number}</span>
          ),
      },
      {
        key: 'kind',
        header: 'Tipo',
        cellClassName: 'text-sm text-gray-700 whitespace-nowrap',
        render: (doc) => (doc.kind === 'entry' ? 'Entrada' : 'Traspaso'),
      },
      {
        key: 'status',
        header: 'Estado',
        render: (doc) => <Pill tone={STATUS_TONE[doc.status] ?? 'muted'}>{statusLabel(doc)}</Pill>,
      },
      {
        key: 'requestedAt',
        header: 'Fecha',
        cellClassName: 'text-sm text-gray-700 whitespace-nowrap',
        render: (doc) => formatInstant(doc.requestedAt),
      },
      {
        key: 'items',
        header: 'Partidas',
        headerClassName: 'text-center',
        cellClassName: 'text-center tabular-nums',
        render: (doc) => doc.items,
      },
      {
        key: 'quantity',
        header: 'Piezas',
        headerClassName: 'text-right',
        cellClassName: 'text-right whitespace-nowrap',
        render: (doc) => <Pieces value={doc.quantity} />,
      },
      {
        key: 'destination',
        header: 'Destino',
        cellClassName: 'text-sm text-gray-700',
        render: (doc) => {
          if (doc.kind === 'entry') return <span className="text-gray-500">Se queda en la planta</span>;
          const destination = branchLabel({ id: '', code: doc.destinationCode, name: doc.destinationName });
          return destination || <span className="text-gray-300">—</span>;
        },
      },
    ],
    [access.read],
  );

  return (
    <div className="space-y-6">
      <Card className="py-0">
        <CardContent className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-gray-900">Cómo llega el producto terminado al almacén</h2>
          <ol className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Step
              number={1}
              title="Entrada de producción en la planta"
              action={
                access.capture ? (
                  <Link href={ENTRY_NEW}>
                    <Button type="button" variant="outline" size="sm">
                      <InboxArrowDownIcon className="h-4 w-4" />
                      Registrar entrada de producción
                    </Button>
                  </Link>
                ) : null
              }
            >
              Lo fabricado se registra como una entrada. Al capturarla elige la sucursal <Strong>{plant}</Strong> y el
              motivo «Producción».
            </Step>
            <Step number={2} title="La aprueba quien tiene ese permiso">
              Mientras está por aprobar, las piezas todavía no cuentan. Al aprobarla ya aparecen aquí, en la planta.
            </Step>
            <Step
              number={3}
              title="Traspaso de la planta al almacén"
              action={
                access.capture && warehouse ? (
                  <Link href={TRANSFER_NEW}>
                    <Button type="button" variant="outline" size="sm">
                      <ArrowsRightLeftIcon className="h-4 w-4" />
                      Traspasar al almacén
                    </Button>
                  </Link>
                ) : null
              }
            >
              {warehouse ? (
                <>
                  Al capturarlo elige <Strong>{plant}</Strong> como origen y <Strong>{warehouse}</Strong> como destino.
                  Las piezas entran al almacén cuando lo recibe.
                </>
              ) : (
                <>
                  Este almacén de materia prima todavía no tiene asignado el almacén que recibe el producto terminado.
                  Pide a Sistemas que lo asigne.
                </>
              )}
            </Step>
          </ol>
          <p className="mt-5 border-t border-border pt-4 text-sm text-gray-600">
            {access.capture
              ? 'Esta pantalla es solo de consulta: las entradas y los traspasos se capturan en Inventario.'
              : 'Esta pantalla es solo de consulta. La captura la hace quien tiene acceso a Inventario.'}
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatTile
          label="Piezas en la planta"
          value={formatPieces(view.totalOnHand)}
          hint="Fabricado que todavía no pasa al almacén"
          icon={CubeIcon}
        />
        <StatTile
          label="Entradas por aprobar"
          value={formatPieces(view.pendingEntries)}
          hint="Todavía no cuentan en la planta"
          icon={ClipboardDocumentCheckIcon}
          tone={view.pendingEntries > 0 ? 'warning' : 'neutral'}
        />
        <StatTile
          label="Traspasos sin recibir"
          value={formatPieces(view.openTransfers)}
          hint="Salen de la planta: por aprobar o en camino"
          icon={TruckIcon}
          tone={view.openTransfers > 0 ? 'warning' : 'neutral'}
        />
      </div>

      <Card className="py-0">
        <CardContent className="p-0">
          <TableHeading
            title="En la planta ahora"
            note={
              view.stock.length > 0
                ? `${formatPieces(view.stock.length)} ${view.stock.length === 1 ? 'clave' : 'claves'} en ${plant}`
                : undefined
            }
          />
          <DataTable<PlantStockRow>
            columns={stockColumns}
            data={view.stock}
            getRowKey={(row) => row.productId}
            minWidthClassName="min-w-[640px]"
            emptyState={
              <EmptyBlock
                icon={CubeIcon}
                title="No hay producto terminado en la planta"
                text="Lo fabricado aparece aquí cuando se aprueba su entrada de producción y deja de aparecer cuando sale en un traspaso al almacén."
              />
            }
          />
        </CardContent>
      </Card>

      <Card className="py-0">
        <CardContent className="p-0">
          <TableHeading
            title="Últimos documentos"
            note="Entradas y traspasos más recientes de la planta. Hora del Centro de México."
          />
          <DataTable<PlantDocumentRow>
            columns={documentColumns}
            data={view.documents}
            getRowKey={(doc) => doc.id}
            minWidthClassName="min-w-[900px]"
            emptyState={
              <EmptyBlock
                icon={ClipboardDocumentCheckIcon}
                title="La planta todavía no tiene documentos"
                text="Aquí salen las entradas de producción y los traspasos al almacén conforme se capturan en Inventario."
              />
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}

function Step({
  number,
  title,
  action,
  children,
}: {
  number: number;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
        {number}
      </span>
      <div className="min-w-0">
        <h3 className="font-semibold text-gray-900">{title}</h3>
        <p className="mt-1 text-sm text-gray-600">{children}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </li>
  );
}

function Strong({ children }: { children: ReactNode }) {
  return <span className="font-semibold text-gray-900">{children}</span>;
}

function Pieces({ value, strong = false }: { value: number; strong?: boolean }) {
  return (
    <span className="tabular-nums">
      <span className={strong ? 'font-semibold text-gray-900' : 'text-gray-700'}>{formatPieces(value)}</span>
      <span className="ml-1 text-xs text-gray-500">pza</span>
    </span>
  );
}

function TableHeading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between">
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {note ? <p className="text-sm text-gray-500">{note}</p> : null}
    </div>
  );
}

function EmptyBlock({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof CubeIcon;
  title: string;
  text: string;
}) {
  return (
    <div className="px-6 py-10 text-center">
      <Icon className="mx-auto mb-3 h-12 w-12 text-gray-300" />
      <h3 className="mb-1 text-base font-bold text-gray-900">{title}</h3>
      <p className="mx-auto max-w-[60ch] text-sm text-gray-500">{text}</p>
    </div>
  );
}
