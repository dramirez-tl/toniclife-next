'use client';

// Vista de Sistemas (permiso mcp:manage): quién tiene tokens, cuánto se usa el conector y la
// bitácora de todos. Desde aquí se revoca el token de cualquier persona, con motivo.
// Las aplicaciones conectadas con inicio de sesión (mig 244) salen en la misma tabla, y abajo
// la lista de las aplicaciones que se han registrado.

import { useState } from 'react';
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { McpCallsTable } from '@/components/admin/mcp/McpCallsTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  useAdminRevokeMcpToken,
  useMcpAdminCalls,
  useMcpAdminOAuthClients,
  useMcpAdminSummary,
  useMcpAdminTokens,
} from '@/hooks/useMcp';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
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
import type { McpAdminToken, McpTokenStatusFilter } from '@/types/mcp';

const PAGE_SIZE = 25;

const STATUS_OPTIONS: { value: McpTokenStatusFilter; label: string }[] = [
  { value: 'active', label: 'Activos' },
  { value: 'expired', label: 'Vencidos' },
  { value: 'revoked', label: 'Revocados' },
  { value: 'all', label: 'Todos' },
];

function Tile({ label, value, tone }: { label: string; value: number | undefined; tone?: 'warn' }) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      {value === undefined ? (
        <Skeleton className="mt-1 h-7 w-12" />
      ) : (
        <p className={`text-2xl font-semibold tabular-nums ${tone === 'warn' && value > 0 ? 'text-amber-700' : ''}`}>
          {value.toLocaleString('es-MX')}
        </p>
      )}
    </div>
  );
}

export function McpAdminPanel({ now, showApps = false }: { now: number; showApps?: boolean }) {
  const summary = useMcpAdminSummary();
  // Aplicaciones registradas para el inicio de sesión (solo si el API ya lo tiene).
  const clients = useMcpAdminOAuthClients(showApps);

  // Tokens de todos
  const [status, setStatus] = useState<McpTokenStatusFilter>('active');
  const [search, setSearch] = useState('');
  const [tokenPage, setTokenPage] = useState(1);
  const term = useDebouncedValue(search.trim());
  const tokens = useMcpAdminTokens({ status, search: term || undefined, page: tokenPage, limit: PAGE_SIZE });

  // Bitácora de todos
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [tool, setTool] = useState('');
  const [callToken, setCallToken] = useState<{ id: string; label: string } | null>(null);
  const [callPage, setCallPage] = useState(1);
  const toolTerm = useDebouncedValue(tool.trim());
  const calls = useMcpAdminCalls({
    tokenId: callToken?.id,
    tool: toolTerm || undefined,
    ...(onlyErrors ? { onlyErrors: true as const } : {}),
    page: callPage,
    limit: PAGE_SIZE,
  });

  // Revocar
  const revoke = useAdminRevokeMcpToken();
  const [toRevoke, setToRevoke] = useState<McpAdminToken | null>(null);
  const [reason, setReason] = useState('');
  const cleanReason = reason.trim();

  const closeRevoke = () => {
    if (revoke.isPending) return;
    setToRevoke(null);
    setReason('');
  };

  const confirmRevoke = async () => {
    if (!toRevoke || cleanReason.length < 3) return;
    try {
      await revoke.mutateAsync({ tokenId: toRevoke.id, reason: cleanReason });
      toast.success(
        mcpTokenKind(toRevoke) === 'oauth'
          ? `Aplicación «${toRevoke.name}» de ${toRevoke.userName} desconectada.`
          : `Token «${toRevoke.name}» de ${toRevoke.userName} revocado.`,
      );
      setToRevoke(null);
      setReason('');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudo revocar el token.'));
    }
  };

  const rows = tokens.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Tokens activos" value={summary.data?.activeTokens} />
        {showApps && summary.data?.activeConnections !== undefined && (
          <Tile label="Aplicaciones conectadas" value={summary.data.activeConnections} />
        )}
        <Tile label="Personas con token" value={summary.data?.usersWithTokens} />
        <Tile label="Vencen en 14 días" value={summary.data?.expiringSoon} tone="warn" />
        <Tile label="Consultas, últimas 24 h" value={summary.data?.calls24h} />
        <Tile label="Consultas, 7 días" value={summary.data?.calls7d} />
        <Tile label="Sin éxito, 7 días" value={summary.data?.errors7d} tone="warn" />
      </div>
      {summary.isError && (
        <p className="text-sm text-destructive">{apiErrorMessage(summary.error, 'No se pudo cargar el resumen.')}</p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Tokens de todo el personal</CardTitle>
          <CardDescription>
            Cada token consulta con los permisos que su dueño tenga HOY. Quitarle un permiso o desactivar a la
            persona en Usuarios surte efecto en el conector en menos de un minuto, sin tocar el token.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-56 flex-1">
              <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setTokenPage(1);
                }}
                placeholder="Persona, correo o nombre del token"
                aria-label="Buscar tokens"
                maxLength={100}
                className="pl-9"
              />
            </div>
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value as McpTokenStatusFilter);
                setTokenPage(1);
              }}
            >
              <SelectTrigger className="w-40" aria-label="Estado del token">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {tokens.isLoading && !tokens.data ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : tokens.isError ? (
            <p className="text-sm text-destructive">
              {apiErrorMessage(tokens.error, 'No se pudieron cargar los tokens.')}
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay tokens con ese filtro.</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Persona</TableHead>
                      <TableHead>Token</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Último uso</TableHead>
                      <TableHead className="text-right">Consultas</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((token) => (
                      <TableRow key={token.id}>
                        <TableCell>
                          <span className="font-medium">{token.userName}</span>
                          {!token.userActive && (
                            <Badge variant="destructive" className="ml-2">
                              Cuenta desactivada
                            </Badge>
                          )}
                          <span className="block text-xs text-muted-foreground">
                            {[token.roleName ?? token.roleCode, token.userEmail].filter(Boolean).join(' · ')}
                          </span>
                        </TableCell>
                        <TableCell>
                          {token.name}
                          {mcpTokenKind(token) === 'oauth' ? (
                            <span className="block text-xs text-muted-foreground">
                              Aplicación conectada (inicio de sesión)
                            </span>
                          ) : (
                            <span className="block font-mono text-xs text-muted-foreground">{token.prefix}…</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={MCP_STATUS_BADGE[token.status]}>{MCP_STATUS_LABEL[token.status]}</Badge>
                            {mcpExpiresSoon(token, now) && <Badge variant="warning">Por vencer</Badge>}
                          </div>
                          <span className="block text-xs text-muted-foreground">
                            {mcpTokenKind(token) === 'oauth' ? mcpConnectionExpiryText(token) : mcpExpiryText(token, now)}
                          </span>
                          {token.status === 'revoked' && (
                            <span className="block text-xs text-muted-foreground">
                              {[token.revokedByName && `Por ${token.revokedByName}`, token.revokeReason]
                                .filter(Boolean)
                                .join(': ')}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {token.lastUsedAt ? mcpDateTime(token.lastUsedAt) : 'Sin usar'}
                          <span className="block text-xs text-muted-foreground">
                            {[token.lastClient, token.lastUsedIp].filter(Boolean).join(' · ')}
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {token.useCount.toLocaleString('es-MX')}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setCallToken({ id: token.id, label: `${token.userName} · ${token.name}` });
                                setCallPage(1);
                              }}
                            >
                              Ver consultas
                            </Button>
                            {token.status === 'active' && (
                              <Button variant="outline" size="sm" onClick={() => setToRevoke(token)}>
                                Revocar
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                <span>
                  {(tokens.data?.total ?? 0).toLocaleString('es-MX')} tokens · página {tokens.data?.page ?? 1} de{' '}
                  {Math.max(tokens.data?.totalPages ?? 1, 1)}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={tokenPage <= 1}
                    onClick={() => setTokenPage((p) => p - 1)}
                  >
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={tokenPage >= (tokens.data?.totalPages ?? 1)}
                    onClick={() => setTokenPage((p) => p + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {showApps && (
        <Card>
          <CardHeader>
            <CardTitle>Aplicaciones registradas</CardTitle>
            <CardDescription>
              Las aplicaciones que han pedido conectarse con inicio de sesión (se registran solas la primera
              vez). Solo se aceptan las que regresan a Claude, a ChatGPT o a un programa en la computadora de la
              persona.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {clients.isLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : clients.isError ? (
              <p className="text-sm text-destructive">
                {apiErrorMessage(clients.error, 'No se pudieron cargar las aplicaciones.')}
              </p>
            ) : (clients.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no se ha registrado ninguna aplicación.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Aplicación</TableHead>
                      <TableHead>Regresa a</TableHead>
                      <TableHead>Registrada</TableHead>
                      <TableHead>Última vez</TableHead>
                      <TableHead className="text-right">Conexiones vigentes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(clients.data ?? []).map((client) => (
                      <TableRow key={client.id}>
                        <TableCell>
                          <span className="font-medium">{client.name}</span>
                          {client.disabledAt && (
                            <Badge variant="destructive" className="ml-2">
                              Inhabilitada
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          {client.redirectUris.map((uri) => (
                            <span key={uri} className="block">
                              {uri}
                            </span>
                          ))}
                        </TableCell>
                        <TableCell className="text-sm">{mcpDateTime(client.createdAt)}</TableCell>
                        <TableCell className="text-sm">
                          {client.lastSeenAt ? mcpDateTime(client.lastSeenAt) : 'Sin uso'}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {client.activeConnections.toLocaleString('es-MX')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Bitácora de consultas</CardTitle>
          <CardDescription>
            Qué se pidió por el conector, quién, con qué filtros y cómo terminó. No guarda la respuesta.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={tool}
              onChange={(e) => {
                setTool(e.target.value);
                setCallPage(1);
              }}
              placeholder="Nombre de la consulta (ej. ventas_por_sucursal)"
              aria-label="Filtrar por consulta"
              maxLength={80}
              className="w-full sm:w-80"
            />
            <div className="flex items-center gap-2">
              <Switch
                id="mcp-only-errors"
                checked={onlyErrors}
                onCheckedChange={(checked) => {
                  setOnlyErrors(checked);
                  setCallPage(1);
                }}
              />
              <Label htmlFor="mcp-only-errors">Solo las que no salieron bien</Label>
            </div>
            {callToken && (
              <Badge variant="info" className="gap-1 py-1">
                {callToken.label}
                <button
                  type="button"
                  aria-label="Quitar filtro de token"
                  onClick={() => {
                    setCallToken(null);
                    setCallPage(1);
                  }}
                  className="rounded hover:bg-black/10"
                >
                  <XMarkIcon className="size-3.5" />
                </button>
              </Badge>
            )}
          </div>
          <McpCallsTable
            page={calls.data}
            loading={calls.isLoading}
            error={calls.isError ? apiErrorMessage(calls.error, 'No se pudo cargar la bitácora.') : null}
            showUser
            emptyText="No hay consultas con ese filtro."
            onPage={setCallPage}
          />
        </CardContent>
      </Card>

      <Dialog open={!!toRevoke} onOpenChange={(open) => !open && closeRevoke()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {toRevoke && mcpTokenKind(toRevoke) === 'oauth' ? 'Desconectar aplicación' : 'Revocar token'}
            </DialogTitle>
            <DialogDescription>
              «{toRevoke?.name}» de {toRevoke?.userName}. Deja de funcionar de inmediato y no se puede deshacer; la
              persona tendrá que{' '}
              {toRevoke && mcpTokenKind(toRevoke) === 'oauth'
                ? 'volver a iniciar sesión desde la aplicación.'
                : 'crear uno nuevo.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="mcp-revoke-reason">Motivo</Label>
            <Textarea
              id="mcp-revoke-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Por ejemplo: equipo extraviado, baja de la persona"
              maxLength={150}
              rows={3}
            />
            <p className="text-xs text-muted-foreground">Queda en el token y en la auditoría.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeRevoke} disabled={revoke.isPending}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => void confirmRevoke()}
              disabled={cleanReason.length < 3 || revoke.isPending}
            >
              {revoke.isPending
                ? 'Revocando…'
                : toRevoke && mcpTokenKind(toRevoke) === 'oauth'
                  ? 'Desconectar'
                  : 'Revocar token'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
