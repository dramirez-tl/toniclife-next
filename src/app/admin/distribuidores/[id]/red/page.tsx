'use client';

// /admin/distribuidores/[id]/red — la red de un distribuidor tal como él la ve
// en su panel ("Mi red": resumen del periodo, niveles, explorador por líneas,
// lista con filtros, volumen por línea directa y ficha del socio), para que
// Comercial y demás colaboradores con customers:read la consulten desde la
// ficha. Solo lectura: sin alta de socios, invitaciones ni descarga (el Excel
// de red del admin sigue en "Actividad por Periodo" de la ficha). Los datos
// salen de /customers/:id/network/* vía <NetworkScopeProvider>.
//
// Es la pestaña «Red» de la ficha: monta el MISMO encabezado y la misma barra
// de pestañas (DistributorFichaHeader + DistributorFichaNav), para que al
// entrar no se pierda el hilo de la consulta. Sigue siendo una ruta aparte
// porque los filtros de la red viven en la URL con su propio `tab`.

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeftIcon } from '@heroicons/react/24/outline';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchCustomerById, selectSelectedCustomer } from '@/store/slices/customersSlice';
import { NetworkScopeProvider } from '@/lib/network/scope';
import { NetworkWorkspace } from '@/components/network/NetworkWorkspace';
import { DistributorFichaHeader, DistributorFichaHeaderSkeleton } from '../DistributorFichaHeader';
import { DistributorFichaNav } from '../DistributorFichaNav';
import { NETWORK_TAB, fichaBasePath } from '../ficha-nav';

export default function AdminDistributorNetworkPage() {
  const params = useParams();
  const id = String(params?.id ?? '');
  const dispatch = useAppDispatch();
  const selected = useAppSelector(selectSelectedCustomer);
  // Viniendo de la ficha el distribuidor ya está en memoria: el encabezado sale al instante.
  const customer = selected && selected.id === id ? selected : null;
  const hasCustomer = customer !== null;
  const [failedId, setFailedId] = useState<string | null>(null);

  useEffect(() => {
    if (!id || hasCustomer) return;
    let cancelled = false;
    void dispatch(fetchCustomerById(id)).then((action) => {
      if (!cancelled && fetchCustomerById.rejected.match(action)) setFailedId(id);
    });
    return () => {
      cancelled = true;
    };
  }, [dispatch, id, hasCustomer]);

  const failed = !hasCustomer && failedId === id;
  const isDistributor = customer?.customerType === 'distributor';

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      {customer ? (
        <>
          <DistributorFichaHeader customer={customer} withNav={isDistributor} />
          {isDistributor && <DistributorFichaNav customerId={customer.id} active={NETWORK_TAB} />}
        </>
      ) : failed ? (
        <div className="border-b border-gray-200 bg-white px-4 py-6 sm:px-6 lg:px-8">
          <p className="text-sm text-red-700">No se pudo cargar la ficha del distribuidor.</p>
        </div>
      ) : (
        <DistributorFichaHeaderSkeleton />
      )}

      <div className="px-4 pb-5 pt-6 sm:px-6 lg:px-8">
        {/* Sin barra de pestañas (no es distribuidor o no cargó la ficha) queda el regreso a la ficha. */}
        {!isDistributor && (customer || failed) && (
          <Link
            href={fichaBasePath(id)}
            className="mb-3 inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900"
          >
            <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
            Volver a la ficha
          </Link>
        )}
        <p className="text-sm text-gray-600">
          Así ve su red el distribuidor en su panel, en «Mi red». Solo consulta: desde aquí no se dan de alta socios ni
          se envían invitaciones.
        </p>
      </div>

      {id && (
        <NetworkScopeProvider customerId={id}>
          <Suspense>
            <NetworkWorkspace fullWidth title="Red del distribuidor" />
          </Suspense>
        </NetworkScopeProvider>
      )}
    </div>
  );
}
