'use client';

// Admin › Conector de IA › Autorizar — a esta pantalla manda el API (/mcp-oauth/authorize)
// cuando una aplicación (la app de Claude, ChatGPT) pide conectarse con inicio de sesión
// (mig 244). La solicitud firmada viaja en la RUTA y no como `?parámetro`, porque el aviso de
// «inicia sesión primero» (middleware y AuthGuard) solo conserva la ruta para regresar.
//
// Es de todo el personal del admin, sin permiso especial: el layout ya exige sesión de
// colaborador y el API vuelve a comprobarlo. Es una pantalla de decisión (como un formulario
// de captura): va centrada, no a todo el ancho.

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { SparklesIcon } from '@heroicons/react/24/outline';
import { McpAuthorizeCard } from '@/components/admin/mcp/McpAuthorizeCard';
import { Skeleton } from '@/components/ui/skeleton';

export default function AutorizarConectorPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AutorizarContent />
    </Suspense>
  );
}

function PageSkeleton() {
  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    </div>
  );
}

function AutorizarContent() {
  const params = useParams<{ solicitud: string | string[] }>();
  const raw = params?.solicitud;
  const request = (Array.isArray(raw) ? raw[0] : raw) ?? '';

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <SparklesIcon className="h-8 w-8 shrink-0" />
            <h1 className="text-2xl font-bold sm:text-3xl">Conector de IA</h1>
          </div>
          <p className="mt-1 text-sm text-white/80 sm:text-base">Autorizar una aplicación con tu usuario.</p>
        </div>
      </div>

      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <McpAuthorizeCard request={request} />
        </div>
      </div>
    </div>
  );
}
