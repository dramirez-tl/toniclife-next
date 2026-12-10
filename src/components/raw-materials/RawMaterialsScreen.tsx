'use client';

// Marco común de las pantallas de Materia Prima: encabezado, selector de
// almacén, accesos a las demás secciones y los estados que comparten todas
// (cargando, módulo sin habilitar, usuario sin almacén).
//
// Cada pantalla recibe el contexto ya resuelto por render-prop:
//   <RawMaterialsScreen title="…" icon={…}>
//     {(ctx) => <Contenido warehouse={ctx.warehouse} can={ctx.can} />}
//   </RawMaterialsScreen>

import { useMemo, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSelector } from 'react-redux';
import { BeakerIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import { useRawWarehouses } from '@/hooks/useRawMaterials';
import {
  MOVEMENT_LABELS,
  isRawMigrationPending,
  rawErrorMessage,
  rawPermissions,
  type RawPermissions,
} from '@/lib/raw-materials';
import type { MovementType, RawWarehouse, RawWarehouseRef, WasteReason } from '@/types/raw-materials';

export const RAW_BASE = '/admin/materia-prima';

/** Secciones del módulo, en el orden en que se trabaja. */
export const RAW_SECTIONS: Array<{ name: string; href: string }> = [
  { name: 'Existencias', href: RAW_BASE },
  { name: 'Entradas', href: `${RAW_BASE}/entradas` },
  { name: 'Salidas', href: `${RAW_BASE}/salidas` },
  { name: 'Merma', href: `${RAW_BASE}/merma` },
  { name: 'Traspasos', href: `${RAW_BASE}/traspasos` },
  { name: 'Inventario físico', href: `${RAW_BASE}/inventario-fisico` },
  { name: 'Kardex', href: `${RAW_BASE}/kardex` },
  { name: 'Catálogo de insumos', href: `${RAW_BASE}/catalogo` },
  { name: 'Proveedores', href: `${RAW_BASE}/proveedores` },
  { name: 'Producto terminado', href: `${RAW_BASE}/producto-terminado` },
];

export interface RawScreenContext {
  /** Almacén elegido (uno de los que el usuario puede operar). */
  warehouse: RawWarehouse;
  /** Almacenes que el usuario puede operar. */
  warehouses: RawWarehouse[];
  /** Todos los almacenes activos (destinos de un traspaso). */
  destinations: RawWarehouseRef[];
  movementLabels: Record<MovementType, string>;
  wasteLabels: Record<WasteReason, string>;
  /** Fecha de negocio (hora Centro) según el servidor, AAAA-MM-DD. */
  today: string;
  can: RawPermissions;
}

interface RawMaterialsScreenProps {
  title: string;
  subtitle?: string;
  icon?: ComponentType<{ className?: string }>;
  /** Botones del encabezado (reciben el contexto: almacén y permisos). */
  actions?: (ctx: RawScreenContext) => ReactNode;
  /** false = la pantalla no depende del almacén (catálogo, proveedores). */
  showWarehouse?: boolean;
  children: (ctx: RawScreenContext) => ReactNode;
}

const STORAGE_KEY = 'mp:almacen';
const STORAGE_EVENT = 'mp:almacen:cambio';

function readStoredWarehouse(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribeStoredWarehouse(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(STORAGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(STORAGE_EVENT, onChange);
  };
}

/** Almacén elegido; se recuerda entre pantallas, pestañas y visitas (por navegador). */
function useSelectedWarehouse(warehouses: RawWarehouse[]): [RawWarehouse | null, (id: string) => void] {
  const storedId = useSyncExternalStore(subscribeStoredWarehouse, readStoredWarehouse, () => null);
  // Respaldo cuando el navegador no deja guardar (modo privado).
  const [sessionId, setSessionId] = useState<string | null>(null);
  const selectedId = sessionId ?? storedId;

  const warehouse = useMemo(
    () => warehouses.find((w) => w.id === selectedId) ?? warehouses[0] ?? null,
    [warehouses, selectedId],
  );

  const select = (id: string) => {
    setSessionId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
      window.dispatchEvent(new Event(STORAGE_EVENT));
    } catch {
      // Sin almacenamiento: la elección dura lo que la pantalla.
    }
  };

  return [warehouse, select];
}

function isActiveSection(pathname: string, href: string): boolean {
  if (href === RAW_BASE) return pathname === RAW_BASE;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function RawMaterialsScreen({
  title,
  subtitle,
  icon: Icon = BeakerIcon,
  actions,
  showWarehouse = true,
  children,
}: RawMaterialsScreenProps) {
  const pathname = usePathname() ?? RAW_BASE;
  const permissions = useSelector(selectUserPermissions);
  const roles = useSelector(selectUserRoles);
  const can = useMemo(() => rawPermissions(permissions, roles), [permissions, roles]);

  const { data, isLoading, error } = useRawWarehouses();
  const warehouses = useMemo(() => data?.items ?? [], [data]);
  const [warehouse, selectWarehouse] = useSelectedWarehouse(warehouses);

  const ctx: RawScreenContext | null =
    data && warehouse
      ? {
          warehouse,
          warehouses,
          destinations: data.destinations,
          movementLabels: { ...MOVEMENT_LABELS, ...data.labels.movements },
          wasteLabels: data.labels.waste,
          today: data.today,
          can,
        }
      : null;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="px-4 pt-8 pb-5 sm:px-6 sm:pt-10 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="mb-2 flex items-center gap-3">
                <Icon className="h-8 w-8 shrink-0 lg:h-9 lg:w-9" />
                <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
              </div>
              {subtitle && <p className="text-sm text-white/80 sm:text-base">{subtitle}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {showWarehouse && ctx && warehouses.length > 1 && (
                <Select value={ctx.warehouse.id} onValueChange={selectWarehouse}>
                  <SelectTrigger
                    aria-label="Almacén de materia prima"
                    className="w-[230px] border-white/40 bg-white/10 text-white [&_svg]:text-white [&_svg]:opacity-90"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {showWarehouse && ctx && warehouses.length === 1 && (
                <span className="rounded-md border border-white/40 bg-white/10 px-3 py-1.5 text-sm">
                  {ctx.warehouse.name}
                </span>
              )}
              {ctx && actions?.(ctx)}
            </div>
          </div>

          <nav aria-label="Secciones de materia prima" className="-mx-1 mt-5 flex gap-1 overflow-x-auto pb-1">
            {RAW_SECTIONS.map((section) => {
              const active = isActiveSection(pathname, section.href);
              return (
                <Link
                  key={section.href}
                  href={section.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors',
                    active ? 'bg-white font-semibold text-[#2f5165]' : 'text-white/85 hover:bg-white/15 hover:text-white',
                  )}
                >
                  {section.name}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="px-4 py-6 sm:px-6 lg:px-8">
        {isLoading ? (
          <RawScreenSkeleton />
        ) : error ? (
          <RawNotice
            title={
              isRawMigrationPending(error)
                ? 'El módulo de materia prima todavía no está habilitado'
                : 'No se pudo abrir Materia Prima'
            }
            text={
              isRawMigrationPending(error)
                ? 'Falta un paso de instalación en el servidor (la migración 234). Avisa a Sistemas; en cuanto se aplique, esta pantalla funciona sin hacer nada más.'
                : rawErrorMessage(error, 'Revisa tu conexión y vuelve a intentar. Si sigue igual, avisa a Sistemas.')
            }
          />
        ) : !ctx ? (
          <RawNotice
            title="Tu usuario no tiene un almacén de materia prima asignado"
            text="Pide a Sistemas que te asigne la sucursal de tu planta (Producción México o Producción Tulsa) para ver su almacén."
          />
        ) : (
          children(ctx)
        )}
      </div>
    </div>
  );
}

export function RawNotice({ title, text }: { title: string; text: string }) {
  return (
    <Card>
      <CardContent className="flex items-start gap-4 p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100">
          <ExclamationTriangleIcon className="h-6 w-6 text-amber-700" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          <p className="mt-1 max-w-[70ch] text-sm text-gray-600">{text}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function RawScreenSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
