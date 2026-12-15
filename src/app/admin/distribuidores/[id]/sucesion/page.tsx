'use client';

// Sucesión de titular (admin › distribuidor): poner a otra persona al frente de
// un número (defunción u otro motivo sustentado por Jurídico). El número conserva
// red, puntos, rango, compras y comisiones; cambian la identidad, lo fiscal, lo
// bancario y el acceso. Solo con el permiso customers:succession.
//
// Formulario de captura ⇒ centrado (regla del admin: lo ancho es para tablas).

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { PermissionGuard } from '@/components/auth';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSuccessionPreview } from '@/hooks/useCustomerSuccession';
import { apiErrorInfo } from '@/lib/api-error';
import { SUCCESSION_PERMISSION, accessOutcomeText } from '@/lib/customer-succession';
import type { SuccessionPreview, SuccessionResult } from '@/types/customer-succession';
import { SuccessionForm } from './SuccessionForm';
import { SuccessionHistory } from './SuccessionHistory';

/** Lo que es del NÚMERO y no cambia con el titular. */
const KEPT = [
  'Número de distribuidor, país, sucursal y estatus',
  'Red: patrocinador, colocación y toda su organización',
  'Puntos, rango y calificaciones',
  'Compras, pedidos y facturas ya emitidas',
  'Comisiones calculadas y pagadas',
];

const CONTAINER = 'mx-auto max-w-3xl px-4 sm:px-6 lg:px-8';

export default function SucesionTitularPage() {
  return (
    <PermissionGuard permissions={[SUCCESSION_PERMISSION]}>
      <SucesionContent />
    </PermissionGuard>
  );
}

function SucesionContent() {
  const params = useParams();
  const id = params.id as string;
  const preview = useSuccessionPreview(id);
  const [applied, setApplied] = useState<{ result: SuccessionResult; newHolderName: string } | null>(null);
  const fichaHref = `/admin/distribuidores/${id}`;
  const customer = preview.data?.customer;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="border-b bg-white">
        <div className={`${CONTAINER} py-6`}>
          <div className="flex items-center gap-4">
            <Link
              href={fichaHref}
              aria-label="Volver a la ficha"
              title="Volver a la ficha"
              className="rounded-lg p-2 transition-colors hover:bg-gray-100"
            >
              <ArrowLeft className="h-5 w-5 text-gray-600" aria-hidden />
            </Link>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-gray-900">Sucesión de titular</h1>
              {customer ? (
                <p className="text-sm text-muted-foreground">
                  {customer.fullName}
                  {customer.customerNumber && (
                    <span className="ml-2 font-mono text-primary">#{customer.customerNumber}</span>
                  )}
                </p>
              ) : (
                preview.isLoading && <Skeleton className="mt-1 h-5 w-64 max-w-full" />
              )}
            </div>
          </div>
        </div>
      </div>

      <div className={`${CONTAINER} space-y-6 py-8`}>
        {preview.isLoading && <SucesionSkeleton />}

        {preview.isError && (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden />
            <AlertTitle>No se pudo abrir la sucesión de esta ficha</AlertTitle>
            <AlertDescription>
              <p>
                {
                  apiErrorInfo(preview.error, 'Vuelve a intentarlo en un momento.', {
                    forbidden: 'Tu usuario no tiene el permiso para ver ni aplicar sucesiones de titular.',
                    notFound: 'La ficha no existe, o el servidor todavía no tiene esta función.',
                  }).message
                }
              </p>
              <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void preview.refetch()}>
                Reintentar
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {preview.data && applied && (
          <AppliedCard
            result={applied.result}
            newHolderName={applied.newHolderName}
            fichaHref={fichaHref}
          />
        )}

        {preview.data && !applied && (
          <>
            <WhatChanges preview={preview.data} />
            {preview.data.blockers.length > 0 && (
              <Alert variant="destructive">
                <TriangleAlert aria-hidden />
                <AlertTitle>Esta ficha no admite la sucesión todavía</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4">
                    {preview.data.blockers.map((blocker) => (
                      <li key={blocker.code}>{blocker.message}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            <SuccessionForm
              customerId={id}
              customerNumber={preview.data.customer.customerNumber}
              currentHolderName={preview.data.customer.fullName}
              addressCount={preview.data.removes.find((item) => item.key === 'addresses')?.count ?? 0}
              blocked={preview.data.blockers.length > 0}
              onApplied={(result, newHolderName) => {
                setApplied({ result, newHolderName });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </>
        )}

        {preview.data && <SuccessionHistory customerId={id} items={preview.data.history} />}
      </div>
    </div>
  );
}

function WhatChanges({ preview }: { preview: SuccessionPreview }) {
  const removed = preview.removes.filter((item) => item.count > 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Qué cambia y qué no</CardTitle>
        <CardDescription>
          La sucesión pone a otra persona al frente del mismo número. Úsala solo con el expediente completo y el visto
          bueno de Jurídico.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-foreground">Se queda con el número</h3>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            {KEPT.map((line) => (
              <li key={line} className="flex gap-2">
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-foreground">Se quita de la ficha (queda en el historial)</h3>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            {removed.map((item) => (
              <li key={item.key} className="flex gap-2">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                <span>
                  {item.label}
                  {(item.key === 'bankAccounts' || item.key === 'addresses') && (
                    <span className="font-medium text-foreground"> · {item.count}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="flex gap-2 text-xs text-muted-foreground md:col-span-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Las comisiones, facturas y recibos que ya se emitieron siguen a nombre de quien eran. El pago de comisiones
          pendientes de la persona anterior lo resuelven Tesorería y Jurídico; esta pantalla no lo toca.
        </p>
      </CardContent>
    </Card>
  );
}

function AppliedCard({
  result,
  newHolderName,
  fichaHref,
}: {
  result: SuccessionResult;
  newHolderName: string;
  fichaHref: string;
}) {
  const access = accessOutcomeText(result.access);
  return (
    <Card className="border-emerald-200">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CircleCheck className="h-5 w-5 text-emerald-600" aria-hidden />
          Sucesión aplicada
        </CardTitle>
        <CardDescription>
          {newHolderName} es titular del número {result.customerNumber ?? ''}. Los datos de la persona anterior
          salieron de la ficha y quedaron en el historial, con el expediente.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert variant={access.ok ? 'default' : 'destructive'}>
          {access.ok ? <Info aria-hidden /> : <TriangleAlert aria-hidden />}
          <AlertTitle>Acceso de quien recibe</AlertTitle>
          <AlertDescription>{access.text}</AlertDescription>
        </Alert>
        <div className="text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Lo que sigue</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Quien recibe registra sus datos fiscales, su cuenta de banco y sus documentos, como cualquier distribuidor.</li>
            <li>Tesorería asigna su régimen de comisiones cuando valide sus documentos.</li>
            <li>El portal anterior no se actualiza con este cambio: ahí sigue apareciendo la persona anterior.</li>
          </ul>
        </div>
        <div className="flex justify-end">
          <Button asChild>
            <Link href={fichaHref}>Volver a la ficha</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function SucesionSkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <Skeleton className="h-56 w-full rounded-xl" />
      <Skeleton className="h-80 w-full rounded-xl" />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
