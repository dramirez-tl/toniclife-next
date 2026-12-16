'use client';

import Link from 'next/link';
import { ArrowLeftIcon, EnvelopeIcon } from '@heroicons/react/24/outline';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/lib/api-error';

export const CORREOS_PATH = '/admin/comercial/correos';

export function CorreosShell({
  title,
  subtitle,
  back = false,
  actions,
  children,
}: {
  title: string;
  subtitle: React.ReactNode;
  back?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50 dark:from-background dark:to-background">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="flex flex-wrap items-end justify-between gap-4 px-4 py-8 sm:px-6 lg:px-8">
          <div className="min-w-0">
            {back && (
              <Link
                href={CORREOS_PATH}
                className="mb-2 inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white"
              >
                <ArrowLeftIcon className="h-4 w-4" aria-hidden />
                Todos los correos
              </Link>
            )}
            <div className="flex items-center gap-3">
              <EnvelopeIcon className="h-8 w-8 shrink-0" aria-hidden />
              <h1 className="text-2xl font-bold break-words sm:text-3xl">{title}</h1>
            </div>
            <div className="mt-2 text-base text-white/80">{subtitle}</div>
          </div>
          {actions}
        </div>
      </div>
      <div className="px-4 py-6 sm:px-6 lg:px-8">{children}</div>
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Alert>
      <AlertTitle>No se pudieron abrir los correos</AlertTitle>
      <AlertDescription>
        <p>
          {apiErrorMessage(error, 'Revisa tu conexión e inténtalo otra vez.', {
            forbidden: 'Tu usuario no tiene acceso a Correos. Pide a Sistemas el permiso Comercial.',
            notFound: 'Correos todavía no está publicado en el servidor.',
          })}
        </p>
        <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
          Reintentar
        </Button>
      </AlertDescription>
    </Alert>
  );
}
