'use client';

// Admin › Conector de IA — tokens personales para consultar el sistema desde Claude y otros
// asistentes (MCP, mig 243).
//
// Sistemas (Diego, 23-dic-2026): «crear un MCP con permisos por rol… los permisos que tengan
// para su usuario sean los mismos que tendrá el usuario para el MCP, y que creen un token para
// ese MCP por usuario para tener control». Primera etapa: solo consultar.
//
// La pantalla es de todo el personal del admin (sin permiso especial): cada quien ve y revoca
// SUS tokens. La pestaña «Sistemas» pide el permiso mcp:manage.
//
// Segunda etapa (Diego, 23-dic-2026: «empieza la segunda etapa con OAuth en staging»): la app
// de Claude y ChatGPT entran con el usuario del admin, sin token (mig 244). Se enciende aparte
// (status.oauth); las aplicaciones conectadas salen en la misma lista que los tokens.

import { Suspense, useEffect, useState } from 'react';
import { SparklesIcon } from '@heroicons/react/24/outline';
import { McpAdminPanel } from '@/components/admin/mcp/McpAdminPanel';
import { McpCallsTable } from '@/components/admin/mcp/McpCallsTable';
import { McpConnectGuide } from '@/components/admin/mcp/McpConnectGuide';
import { McpCreateTokenDialog } from '@/components/admin/mcp/McpCreateTokenDialog';
import { McpMyTokens } from '@/components/admin/mcp/McpMyTokens';
import { McpToolsList } from '@/components/admin/mcp/McpToolsList';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useMcpMyCalls, useMcpStatus } from '@/hooks/useMcp';
import { hasAnyPermission } from '@/lib/admin-nav-filter';
import { apiErrorMessage } from '@/lib/api-error';
import api from '@/lib/axios';
import { isMcpPending, mcpEndpointUrl } from '@/lib/mcp';
import { useAppSelector } from '@/store/hooks';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import type { McpAccessStatus } from '@/types/mcp';

const PAGE_SIZE = 25;

export default function ConectorIaPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ConectorIaContent />
    </Suspense>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-4 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-1">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{children}</p>
      </CardContent>
    </Card>
  );
}

function ConectorIaContent() {
  const status = useMcpStatus();

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <SparklesIcon className="h-8 w-8 shrink-0" />
            <h1 className="text-2xl font-bold sm:text-3xl">Conector de IA</h1>
          </div>
          <p className="mt-1 text-sm text-white/80 sm:text-base">
            Consulta el sistema desde Claude y otros asistentes con tu propio token. Por ahí ves lo mismo que tu
            usuario ve aquí en el admin, y nada más.
          </p>
        </div>
      </div>

      <div className="px-4 py-6 sm:px-6 lg:px-8">
        {status.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-96 max-w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : status.isError ? (
          isMcpPending(status.error) ? (
            <Notice title="El conector todavía no está disponible">
              Avisa a Sistemas: falta publicar el conector en el servidor.
            </Notice>
          ) : (
            <Notice title="No se pudo cargar">
              {apiErrorMessage(status.error, 'Intenta de nuevo en un momento.')}
            </Notice>
          )
        ) : !status.data ? null : !status.data.schema ? (
          <Notice title="El conector todavía no está activado">
            Avisa a Sistemas: falta aplicar la migración 243 en la base de datos.
          </Notice>
        ) : !status.data.staff ? (
          <Notice title="Solo para el personal del admin">
            Tu cuenta no puede tener tokens del conector. Si crees que es un error, avisa a Sistemas.
          </Notice>
        ) : (
          <Ready status={status.data} />
        )}
      </div>
    </div>
  );
}

function Ready({ status }: { status: McpAccessStatus }) {
  const permissions = useAppSelector(selectUserPermissions);
  const roles = useAppSelector(selectUserRoles);
  const canManage = roles.includes('super_admin') || hasAnyPermission(permissions, ['mcp:manage']);

  const [tab, setTab] = useState('tokens');
  const [creating, setCreating] = useState(false);
  const [callPage, setCallPage] = useState(1);
  const calls = useMcpMyCalls({ page: callPage, limit: PAGE_SIZE }, tab === 'activity');

  // «Vence en N días» depende de la hora.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const url = mcpEndpointUrl(api.defaults.baseURL ?? '', status.endpointPath);
  // Dirección con inicio de sesión (la da el API ya completa), solo si está encendida aquí.
  const oauthUrl = status.oauth?.ready ? status.oauth.url : null;

  return (
    <div className="space-y-4">
      {!status.enabledHere &&
        (oauthUrl ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>En este servidor los tokens personales están apagados.</strong> Sí puedes conectar la app de
            Claude o ChatGPT con tu inicio de sesión (pasos a la derecha), y ver o revocar lo que ya tengas.
          </div>
        ) : (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>El conector está apagado en este servidor.</strong> Puedes ver y revocar tus tokens, pero no
            crear nuevos ni conectarte hasta que Sistemas lo encienda.
          </div>
        ))}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex w-full flex-wrap justify-start gap-1 group-data-[orientation=horizontal]/tabs:h-auto sm:w-fit">
          <TabsTrigger value="tokens" className="h-9 flex-none px-4">
            Mis tokens
          </TabsTrigger>
          <TabsTrigger value="tools" className="h-9 flex-none px-4">
            Qué puedo consultar
          </TabsTrigger>
          <TabsTrigger value="activity" className="h-9 flex-none px-4">
            Mi actividad
          </TabsTrigger>
          {canManage && (
            <TabsTrigger value="admin" className="h-9 flex-none px-4">
              Sistemas
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="tokens" className="mt-4">
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <div className="min-w-0 space-y-6">
              <McpMyTokens status={status} now={now} onCreate={() => setCreating(true)} />
              <Card>
                <CardHeader>
                  <CardTitle>Lo que debes saber</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="list-disc space-y-2 pl-5 text-sm">
                    <li>
                      <strong>Solo consulta.</strong> Por el conector no se puede vender, facturar, timbrar ni
                      cambiar nada.
                    </li>
                    <li>
                      <strong>Mismos permisos que tu usuario.</strong> Si aquí no puedes ver un reporte, por el
                      conector tampoco.
                    </li>
                    <li>
                      <strong>Todo queda registrado</strong> a tu nombre: qué consultaste, cuándo y desde qué
                      programa. Hasta {status.limits.callsPerMinute} consultas por minuto por persona.
                    </li>
                    <li>
                      <strong>Datos sensibles ocultos.</strong> RFC, CURP, cuentas bancarias y contraseñas no
                      salen; correos y teléfonos salen parciales.
                    </li>
                    <li>
                      <strong>Lo que consultes viaja a tu asistente</strong> (Claude u otro). Usa la cuenta de
                      trabajo y pregunta solo lo que tu puesto necesita.
                    </li>
                    <li>
                      <strong>El token es como tu contraseña.</strong> No lo compartas; si lo pierdes, revócalo y
                      crea otro.
                    </li>
                    <li>
                      <strong>Si cambias tu contraseña,</strong> los tokens que ya tenías dejan de servir: crea
                      nuevos.{oauthUrl && ' Las aplicaciones conectadas también se cierran: vuelve a conectarlas.'}
                    </li>
                    {oauthUrl && (
                      <li>
                        <strong>Autoriza solo lo que tú iniciaste.</strong> La pantalla «Autorizar» aparece
                        cuando conectas una aplicación; si te llega por un enlace que no pediste, cancela.
                      </li>
                    )}
                  </ul>
                </CardContent>
              </Card>
            </div>
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Cómo conectarlo</CardTitle>
                <CardDescription>
                  {oauthUrl
                    ? 'La app de Claude y ChatGPT entran con tu inicio de sesión, sin token. Los demás programas usan un token: créalo y sigue sus pasos.'
                    : 'Crea tu token y sigue los pasos del programa que uses. Al crear el token te damos estos mismos pasos ya con el token puesto.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <McpConnectGuide url={url} oauthUrl={oauthUrl} />
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="tools" className="mt-4">
          <McpToolsList />
        </TabsContent>

        <TabsContent value="activity" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Mi actividad</CardTitle>
              <CardDescription>
                Lo que se ha consultado con tus tokens. Si ves algo que no hiciste tú, revoca ese token y avisa a
                Sistemas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <McpCallsTable
                page={calls.data}
                loading={calls.isLoading}
                error={calls.isError ? apiErrorMessage(calls.error, 'No se pudo cargar tu actividad.') : null}
                emptyText="Todavía no hay consultas con tus tokens."
                onPage={setCallPage}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {canManage && (
          <TabsContent value="admin" className="mt-4">
            <McpAdminPanel now={now} showApps={status.oauth !== undefined} />
          </TabsContent>
        )}
      </Tabs>

      {creating && (
        <McpCreateTokenDialog open onOpenChange={setCreating} limits={status.limits} url={url} oauthUrl={oauthUrl} />
      )}
    </div>
  );
}
