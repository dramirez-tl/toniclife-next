'use client';

// Pantalla «Autorizar»: una aplicación (Claude, ChatGPT…) pide conectarse al conector de IA
// con el usuario que tiene la sesión abierta. Aquí la persona ve QUÉ aplicación es y A DÓNDE
// regresa, y decide. La solicitud llega firmada por el API en la dirección: esta pantalla no
// la interpreta, solo la devuelve al API, que es quien comprueba todo y dice a dónde regresar.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ExclamationTriangleIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useApproveMcpOAuth, useDenyMcpOAuth, useMcpOAuthRequest } from '@/hooks/useMcp';
import {
  MCP_CONSENT_ARM_MS,
  mcpConsentArmed,
  mcpMinutesLeft,
  mcpOAuthProblem,
  mcpSafeReturnUrl,
  type McpOAuthProblem,
} from '@/lib/mcp';
import { useAppSelector } from '@/store/hooks';
import { selectUser } from '@/store/slices/authSlice';
import type { McpOAuthConsentResult } from '@/types/mcp';

const CONNECTOR_PAGE = '/admin/conector-ia';

const BAD_RETURN: McpOAuthProblem = {
  title: 'No se pudo regresar a la aplicación',
  message: 'La dirección de regreso no es de las permitidas. No se conectó nada; avisa a Sistemas.',
  final: true,
};

function Problem({ problem, onRetry }: { problem: McpOAuthProblem; onRetry?: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ExclamationTriangleIcon className="size-5 shrink-0 text-amber-600" />
          {problem.title}
        </CardTitle>
        <CardDescription>{problem.message}</CardDescription>
      </CardHeader>
      <CardFooter className="flex flex-wrap justify-end gap-2">
        {!problem.final && onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Reintentar
          </Button>
        )}
        <Button asChild>
          <Link href={CONNECTOR_PAGE}>Ir a Conector de IA</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="w-36 shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/**
 * «Autorizar» se enciende hasta que la tarjeta lleva un momento a la vista y con el foco en esta
 * ventana. Así un clic que venía para otra página (un doble clic, una ventana que se abre justo
 * debajo del cursor) cae en un botón apagado. Si la ventana pierde el foco o se oculta, la espera
 * empieza otra vez. El clic además se comprueba contra el reloj, no solo contra lo que se pintó.
 */
function useConsentArmed(): { armed: boolean; isArmedNow: () => boolean } {
  const [armed, setArmed] = useState(false);
  const attentiveSince = useRef<number | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const start = () => {
      window.clearTimeout(timer);
      const attentive = document.visibilityState === 'visible' && document.hasFocus();
      attentiveSince.current = attentive ? performance.now() : null;
      // Un poco más que el mínimo: el temporizador puede adelantarse un milisegundo.
      if (attentive) timer = window.setTimeout(() => setArmed(true), MCP_CONSENT_ARM_MS + 50);
    };
    const restart = () => {
      setArmed(false);
      start();
    };
    start();
    window.addEventListener('focus', restart);
    window.addEventListener('blur', restart);
    document.addEventListener('visibilitychange', restart);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', restart);
      window.removeEventListener('blur', restart);
      document.removeEventListener('visibilitychange', restart);
    };
  }, []);

  const isArmedNow = useCallback(() => mcpConsentArmed(attentiveSince.current, performance.now()), []);
  return { armed, isArmedNow };
}

/** Los dos botones. Va aparte para que la espera cuente desde que la tarjeta se ve, no desde la carga. */
function ConsentActions({
  busy,
  atLimit,
  approving,
  denying,
  onApprove,
  onDeny,
}: {
  busy: boolean;
  atLimit: boolean;
  approving: boolean;
  denying: boolean;
  onApprove: () => void;
  onDeny: () => void;
}) {
  const { armed, isArmedNow } = useConsentArmed();
  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={onDeny} disabled={busy}>
        {denying ? 'Cancelando…' : 'Cancelar'}
      </Button>
      <Button
        onClick={() => {
          if (isArmedNow()) onApprove();
        }}
        disabled={busy || atLimit || !armed}
      >
        {approving ? 'Autorizando…' : 'Autorizar'}
      </Button>
    </div>
  );
}

export function McpAuthorizeCard({ request }: { request: string }) {
  const user = useAppSelector(selectUser);
  const view = useMcpOAuthRequest(request);
  const approve = useApproveMcpOAuth();
  const deny = useDenyMcpOAuth();
  const [problem, setProblem] = useState<McpOAuthProblem | null>(null);
  // Ya se decidió y el navegador va de regreso a la aplicación: no se puede pulsar otra vez.
  const [leaving, setLeaving] = useState<'approved' | 'denied' | null>(null);

  // «Vence en N minutos» depende de la hora.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const goBack = (result: McpOAuthConsentResult, kind: 'approved' | 'denied') => {
    const target = mcpSafeReturnUrl(result.redirectTo);
    if (!target) {
      setProblem(BAD_RETURN);
      return;
    }
    setLeaving(kind);
    window.location.assign(target);
  };

  const onApprove = async () => {
    setProblem(null);
    try {
      goBack(await approve.mutateAsync(request), 'approved');
    } catch (err) {
      setProblem(mcpOAuthProblem(err));
    }
  };

  const onDeny = async () => {
    setProblem(null);
    try {
      goBack(await deny.mutateAsync(request), 'denied');
    } catch (err) {
      setProblem(mcpOAuthProblem(err));
    }
  };

  if (!request) {
    return (
      <Problem
        problem={{
          title: 'La solicitud de conexión no es válida',
          message: 'El enlace está incompleto. Regresa a tu asistente y vuelve a iniciar la conexión.',
          final: true,
        }}
      />
    );
  }

  if (view.isLoading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-72 max-w-full" />
          <Skeleton className="h-4 w-full" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (view.isError || !view.data) {
    return (
      <Problem
        problem={
          view.isError
            ? mcpOAuthProblem(view.error)
            : { title: 'No se pudo continuar', message: 'Intenta de nuevo en un momento.', final: false }
        }
        onRetry={() => void view.refetch()}
      />
    );
  }

  // Un problem «final» (venció, ya se usó, tope) sustituye la tarjeta: ya no hay qué decidir.
  if (problem?.final) return <Problem problem={problem} />;

  const data = view.data;
  const minutesLeft = mcpMinutesLeft(data.expiresAt, now);
  if (minutesLeft === 0 && !leaving) {
    return (
      <Problem
        problem={{
          title: 'La solicitud de conexión venció',
          message: 'Solo dura unos minutos. Regresa a tu asistente y vuelve a iniciar la conexión.',
          final: true,
        }}
      />
    );
  }

  const atLimit = data.connections >= data.maxConnections;
  const busy = approve.isPending || deny.isPending || leaving !== null;
  const userName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-start gap-2 text-xl">
          <ShieldCheckIcon className="mt-0.5 size-6 shrink-0 text-primary" />
          <span className="[overflow-wrap:anywhere]">¿Conectar «{data.clientName}» con tu usuario?</span>
        </CardTitle>
        <CardDescription>
          Esta aplicación pide consultar el sistema en tu nombre, por el conector de IA. Revisa los datos antes
          de autorizar.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <dl className="divide-y divide-border rounded-lg border border-border px-4">
          <Row label="Aplicación">{data.clientName}</Row>
          <Row label="Al autorizar regresas a">
            {data.local ? (
              <>
                Un programa en esta computadora{' '}
                <span className="font-normal text-muted-foreground">({data.redirectHost})</span>
              </>
            ) : (
              data.redirectHost
            )}
          </Row>
          <Row label="Tu usuario">
            {userName || user?.email || 'El de esta sesión'}
            {userName && user?.email && (
              <span className="block font-normal text-muted-foreground">{user.email}</span>
            )}
          </Row>
          <Row label="Aplicaciones conectadas">
            {data.connections} de {data.maxConnections}
          </Row>
        </dl>

        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-medium">¿No fuiste tú quien inició esta conexión?</p>
          <p className="mt-0.5">
            Autoriza solo si acabas de pedirla tú desde «{data.clientName}». Si llegaste aquí por un enlace que
            te mandaron por mensaje o correo, pulsa «Cancelar»: Sistemas nunca te va a pedir que autorices una
            aplicación.
            {data.local && ' Esta corre en tu computadora: autoriza solo si tú la abriste en este equipo.'}
          </p>
        </div>

        <div>
          <p className="text-sm font-medium">Si autorizas, la aplicación podrá:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              <strong className="font-medium text-foreground">Consultar</strong> lo mismo que tu usuario ve en
              el admin. No puede vender, facturar, timbrar ni cambiar nada.
            </li>
            <li>
              Todo lo que consulte queda <strong className="font-medium text-foreground">registrado a tu nombre</strong>.
            </li>
            <li>RFC, CURP, cuentas bancarias y contraseñas no salen; correos y teléfonos salen parciales.</li>
            <li>
              Puedes <strong className="font-medium text-foreground">desconectarla cuando quieras</strong> en
              Conector de IA. Si deja de usarse 30 días, se cierra sola.
            </li>
          </ul>
        </div>

        {atLimit && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Ya tienes el máximo de aplicaciones conectadas. Desconecta una que ya no uses en{' '}
            <Link href={CONNECTOR_PAGE} className="font-medium text-primary underline underline-offset-2">
              Conector de IA
            </Link>{' '}
            y vuelve a iniciar la conexión desde tu asistente.
          </p>
        )}

        {problem && !problem.final && (
          <p role="alert" className="rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive">
            <strong className="font-medium">{problem.title}.</strong> {problem.message}
          </p>
        )}
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {leaving === 'approved'
            ? `Listo. Regresando a «${data.clientName}»…`
            : leaving === 'denied'
              ? `Cancelado. Regresando a «${data.clientName}»…`
              : minutesLeft === 1
                ? 'La solicitud vence en menos de 1 minuto.'
                : `La solicitud vence en ${minutesLeft} minutos.`}
        </p>
        <ConsentActions
          busy={busy}
          atLimit={atLimit}
          approving={approve.isPending}
          denying={deny.isPending}
          onApprove={() => void onApprove()}
          onDeny={() => void onDeny()}
        />
      </CardFooter>
    </Card>
  );
}
