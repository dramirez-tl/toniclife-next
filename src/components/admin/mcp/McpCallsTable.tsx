'use client';

// Tabla de consultas hechas por el conector. La usan «Mi actividad» y la vista de Sistemas
// (esta última agrega quién consultó).

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { mcpArgsText, mcpCallOutcome, mcpDateTime, mcpDuration } from '@/lib/mcp';
import type { McpAdminCall, McpCall, McpPage } from '@/types/mcp';

interface Props {
  page: McpPage<McpCall | McpAdminCall> | undefined;
  loading: boolean;
  error: string | null;
  /** Vista de Sistemas: muestra la persona. */
  showUser?: boolean;
  emptyText: string;
  onPage: (page: number) => void;
}

const isAdminCall = (call: McpCall | McpAdminCall): call is McpAdminCall => 'userName' in call;

export function McpCallsTable({ page, loading, error, showUser = false, emptyText, onPage }: Props) {
  if (loading && !page) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!page || page.data.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cuándo</TableHead>
              {showUser && <TableHead>Quién</TableHead>}
              <TableHead>Consulta</TableHead>
              <TableHead>Resultado</TableHead>
              <TableHead className="text-right">Tardó</TableHead>
              <TableHead>Token</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.data.map((call) => {
              const args = mcpArgsText(call.args);
              return (
                <TableRow key={call.id}>
                  <TableCell className="whitespace-nowrap text-sm">{mcpDateTime(call.createdAt)}</TableCell>
                  {showUser && (
                    <TableCell className="text-sm">
                      {isAdminCall(call) ? call.userName : ''}
                      {isAdminCall(call) && call.clientIp && (
                        <span className="block text-xs text-muted-foreground">{call.clientIp}</span>
                      )}
                    </TableCell>
                  )}
                  <TableCell className="max-w-[28rem]">
                    <span className="font-mono text-xs">{call.tool}</span>
                    {args && <span className="block truncate text-xs text-muted-foreground">{args}</span>}
                  </TableCell>
                  <TableCell>
                    <Badge variant={call.ok ? (call.truncated ? 'warning' : 'success') : 'destructive'}>
                      {mcpCallOutcome(call)}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                    {mcpDuration(call.durationMs)}
                  </TableCell>
                  <TableCell className="text-sm">
                    {call.tokenName}
                    {call.client && <span className="block text-xs text-muted-foreground">{call.client}</span>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          {page.total.toLocaleString('es-MX')} {page.total === 1 ? 'consulta' : 'consultas'} · página {page.page} de{' '}
          {Math.max(page.totalPages, 1)}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page.page <= 1} onClick={() => onPage(page.page - 1)}>
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page.page >= page.totalPages}
            onClick={() => onPage(page.page + 1)}
          >
            Siguiente
          </Button>
        </div>
      </div>
    </div>
  );
}
