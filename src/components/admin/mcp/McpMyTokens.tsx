'use client';

// Mis tokens: cuáles tengo, cuándo se usaron por última vez y el botón para revocarlos.
// Desde la mig 244 la misma lista trae las aplicaciones conectadas con inicio de sesión
// (kind = 'oauth'): no tienen token que enseñar y se «desconectan» en vez de revocarse.

import { useState } from 'react';
import { KeyIcon, PlusIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMcpMyTokens, useRevokeMcpToken } from '@/hooks/useMcp';
import { apiErrorMessage } from '@/lib/api-error';
import {
  MCP_STATUS_BADGE,
  MCP_STATUS_LABEL,
  mcpConnectionExpiryText,
  mcpDateTime,
  mcpExpiresSoon,
  mcpExpiryText,
  mcpTokenKind,
} from '@/lib/mcp';
import { cn } from '@/lib/utils';
import type { McpAccessStatus, McpToken } from '@/types/mcp';

interface Props {
  status: McpAccessStatus;
  now: number;
  onCreate: () => void;
}

export function McpMyTokens({ status, now, onCreate }: Props) {
  const tokens = useMcpMyTokens();
  const revoke = useRevokeMcpToken();
  const [toRevoke, setToRevoke] = useState<McpToken | null>(null);

  const rows = tokens.data ?? [];
  // El tope de tokens cuenta solo los personales; las aplicaciones conectadas llevan el suyo.
  const active = rows.filter((t) => t.status === 'active' && mcpTokenKind(t) === 'personal').length;
  const connected = rows.filter((t) => t.status === 'active' && mcpTokenKind(t) === 'oauth').length;
  const atLimit = active >= status.limits.maxActiveTokens;
  const canCreate = status.ready && !atLimit;
  const signIn = status.oauth?.ready === true;
  const showApps = signIn || rows.some((t) => mcpTokenKind(t) === 'oauth');
  const revokingApp = toRevoke ? mcpTokenKind(toRevoke) === 'oauth' : false;

  const confirmRevoke = async () => {
    if (!toRevoke) return;
    try {
      await revoke.mutateAsync(toRevoke.id);
      toast.success(
        revokingApp
          ? `«${toRevoke.name}» quedó desconectada. Ya no puede consultar con tu usuario.`
          : `«${toRevoke.name}» quedó revocado. El programa que lo usaba ya no puede consultar.`,
      );
      setToRevoke(null);
    } catch (err) {
      toast.error(apiErrorMessage(err, revokingApp ? 'No se pudo desconectar la aplicación.' : 'No se pudo revocar el token.'));
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{showApps ? 'Mis tokens y aplicaciones conectadas' : 'Mis tokens'}</CardTitle>
          <CardDescription>
            {active} de {status.limits.maxActiveTokens} tokens activos. Cada token es una llave tuya para un
            programa.
            {showApps &&
              ` ${connected} de ${status.oauth?.maxConnections ?? 12} aplicaciones conectadas con tu inicio de sesión.`}
          </CardDescription>
        </div>
        <Button onClick={onCreate} disabled={!canCreate}>
          <PlusIcon /> Crear token
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {atLimit && status.ready && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Llegaste al máximo de tokens activos. Revoca uno que ya no uses para crear otro.
          </p>
        )}
        {tokens.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : tokens.isError ? (
          <p className="text-sm text-destructive">
            {apiErrorMessage(tokens.error, 'No se pudieron cargar tus tokens.')}
          </p>
        ) : rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
            <KeyIcon className="mx-auto mb-2 size-8 text-muted-foreground" />
            <p className="text-sm font-medium">
              {showApps ? 'Todavía no tienes tokens ni aplicaciones conectadas' : 'Todavía no tienes tokens'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {signIn && !status.ready
                ? 'Conecta la app de Claude o ChatGPT con tu inicio de sesión siguiendo los pasos de la derecha.'
                : 'Crea uno y conéctalo a tu asistente siguiendo los pasos de la derecha.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {rows.map((token) => {
              const isApp = mcpTokenKind(token) === 'oauth';
              return (
                <li
                  key={token.id}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3',
                    token.status !== 'active' && 'bg-muted/50',
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">{token.name}</span>
                      {isApp && <Badge variant="info">Aplicación conectada</Badge>}
                      <Badge variant={MCP_STATUS_BADGE[token.status]}>
                        {isApp && token.status === 'revoked' ? 'Desconectada' : MCP_STATUS_LABEL[token.status]}
                      </Badge>
                      {mcpExpiresSoon(token, now) && <Badge variant="warning">Por vencer</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {isApp ? (
                        <>Con tu inicio de sesión · {mcpConnectionExpiryText(token)}</>
                      ) : (
                        <>
                          <span className="font-mono">{token.prefix}…</span> · {mcpExpiryText(token, now)}
                        </>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {token.lastUsedAt
                        ? `Último uso: ${mcpDateTime(token.lastUsedAt)}${token.lastClient ? ` · ${token.lastClient}` : ''} · ${token.useCount.toLocaleString('es-MX')} consultas`
                        : 'Sin usar todavía'}
                    </p>
                    {token.status === 'revoked' && token.revokeReason && (
                      <p className="text-xs text-muted-foreground">Motivo: {token.revokeReason}</p>
                    )}
                  </div>
                  {token.status === 'active' && (
                    <Button variant="outline" size="sm" onClick={() => setToRevoke(token)}>
                      {isApp ? 'Desconectar' : 'Revocar'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={!!toRevoke} onOpenChange={(open) => !open && !revoke.isPending && setToRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {revokingApp ? '¿Desconectar' : '¿Revocar'} «{toRevoke?.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {revokingApp
                ? 'La aplicación dejará de poder consultar con tu usuario de inmediato. Para volver a conectarla tendrás que iniciar sesión otra vez desde la aplicación.'
                : 'El programa que lo usa dejará de poder consultar de inmediato. No se puede deshacer: para volver a conectarlo tendrás que crear un token nuevo.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoke.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmRevoke();
              }}
              disabled={revoke.isPending}
            >
              {revoke.isPending
                ? revokingApp
                  ? 'Desconectando…'
                  : 'Revocando…'
                : revokingApp
                  ? 'Sí, desconectar'
                  : 'Sí, revocar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
