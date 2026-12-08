'use client';

// DistributorFichaHeader — encabezado de la ficha: regresar a la lista, nombre,
// estatus, tipo, número y país, «Editar» y el cambio de estatus. Lo comparten la ficha
// (/admin/distribuidores/[id]) y la página de su red (…/[id]/red) para que al
// cambiar de pestaña el encabezado no desaparezca. Con `withNav` va sin borde
// inferior: lo cierra la barra de pestañas (DistributorFichaNav) que sigue.

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, GlobeAmericasIcon, PencilIcon } from '@heroicons/react/24/outline';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useAppDispatch } from '@/store/hooks';
import { updateCustomer } from '@/store/slices/customersSlice';
import type { Customer, CustomerStatus } from '@/types/customer';
import { useDistributorCountry } from './useDistributorCountry';

const statusColors: Record<string, string> = {
  active: 'bg-green-100 text-green-800',
  inactive: 'bg-gray-100 text-gray-800',
  pending: 'bg-yellow-100 text-yellow-800',
  suspended: 'bg-red-100 text-red-800',
};

const statusLabels: Record<string, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
  pending: 'Pendiente',
  suspended: 'Suspendido',
};

const STATUS_OPTIONS = [
  { value: 'active', label: 'Activar' },
  { value: 'inactive', label: 'Desactivar' },
  { value: 'pending', label: 'Pendiente' },
  { value: 'suspended', label: 'Suspender' },
];

type HeaderCustomer = Pick<
  Customer,
  'id' | 'firstName' | 'lastName' | 'status' | 'customerType' | 'customerNumber' | 'countryId'
>;

interface DistributorFichaHeaderProps {
  customer: HeaderCustomer;
  /** Le sigue la barra de pestañas (solo los distribuidores la tienen). */
  withNav: boolean;
}

export function DistributorFichaHeader({ customer, withNav }: DistributorFichaHeaderProps) {
  const dispatch = useAppDispatch();
  const [statusChangeLoading, setStatusChangeLoading] = useState(false);
  // De qué país es, a la vista en todas las pestañas (8-dic-2026).
  const { country } = useDistributorCountry(customer.countryId);

  const handleStatusChange = async (newStatus: CustomerStatus) => {
    setStatusChangeLoading(true);
    await dispatch(updateCustomer({ id: customer.id, data: { status: newStatus } }));
    setStatusChangeLoading(false);
  };

  return (
    <div className={cn('bg-white', !withNav && 'border-b')}>
      <div className={cn('px-4 sm:px-6 lg:px-8', withNav ? 'pb-3 pt-6' : 'py-6')}>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href="/admin/distribuidores"
              aria-label="Volver a la lista de distribuidores"
              title="Volver a la lista"
              className="rounded-lg p-2 transition-colors hover:bg-gray-100"
            >
              <ArrowLeftIcon className="h-5 w-5 text-gray-600" aria-hidden />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-2xl font-bold text-gray-900">
                  {customer.firstName} {customer.lastName}
                </h1>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusColors[customer.status]}`}>
                  {statusLabels[customer.status]}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-gray-500">
                  {customer.customerType === 'distributor' ? 'Distribuidor' : 'Cliente'}
                </span>
                <code className="rounded bg-gray-100 px-2 py-1 text-sm">{customer.customerNumber || '-'}</code>
                {country && (
                  <span className="flex items-center gap-1.5 text-sm text-gray-600" title="País del distribuidor">
                    <GlobeAmericasIcon className="h-4 w-4 text-gray-400" aria-hidden />
                    {country.name}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href={`/admin/distribuidores/${customer.id}/editar`}
              className="flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 transition-colors hover:bg-gray-50"
            >
              <PencilIcon className="h-4 w-4" aria-hidden />
              Editar
            </Link>
            <SearchableSelect
              options={STATUS_OPTIONS}
              value={customer.status}
              onChange={(val) => void handleStatusChange(val as CustomerStatus)}
              showAllOption={false}
              disabled={statusChangeLoading}
              // Ancho fijo: el selector pide todo el ancho de su renglón y aquí se salía de la pantalla por la derecha.
              className="w-40"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Lo que ocupa el encabezado con su barra de pestañas mientras carga (sin saltos al llegar los datos). */
export function DistributorFichaHeaderSkeleton() {
  return (
    <div className="border-b border-gray-200 bg-white" aria-hidden>
      <div className="px-4 pb-3 pt-6 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-72 max-w-full" />
            <Skeleton className="h-6 w-44" />
          </div>
        </div>
      </div>
      <div className="flex gap-6 px-4 pb-3 pt-3 sm:px-6 lg:px-8">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-5 w-16" />
      </div>
    </div>
  );
}
