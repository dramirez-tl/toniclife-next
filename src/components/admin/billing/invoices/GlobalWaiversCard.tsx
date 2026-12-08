// GlobalWaiversCard — Días que una sucursal dejó sin facturar, con el motivo que
// escribió en la caja (candado de las 11:00 por la factura global del día
// anterior, POS 2.6.0; Operaciones, 8-dic-2026). Solo lectura: no emite ni cambia
// nada. Sin motivos capturados no se muestra.
'use client';

import { useMemo } from 'react';
import { PencilSquareIcon } from '@heroicons/react/24/outline';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { DEFAULT_TIMEZONE, formatDateTimeLocal } from '@/lib/timezone-utils';
import {
  sortWaivers,
  waiverBranchLabel,
  waiverDayStatusLabel,
  waiverTicketsText,
} from '@/lib/billing/global-waivers';
import { formatCurrency, type GlobalWaiverRecord } from '@/types/billing';
import { formatIsoDate } from './useBranchTimezone';

interface GlobalWaiversCardProps {
  waivers: GlobalWaiverRecord[] | undefined;
  /** Con una sucursal elegida la columna «Sucursal» sobra. */
  showBranch: boolean;
  /** Zona para la hora de captura (la de la sucursal elegida o la del Centro). */
  timezone?: string;
  /** Abre ese día de esa sucursal en la pantalla. */
  onPick: (waiver: GlobalWaiverRecord) => void;
}

export function GlobalWaiversCard({ waivers, showBranch, timezone, onPick }: GlobalWaiversCardProps) {
  const rows = useMemo(() => sortWaivers(waivers ?? []), [waivers]);
  if (rows.length === 0) return null;

  const columns: DataTableColumn<GlobalWaiverRecord>[] = [
    {
      key: 'day',
      header: 'Día sin facturar',
      render: (w) => <span className="whitespace-nowrap text-sm font-medium">{formatIsoDate(w.localDate)}</span>,
    },
    ...(showBranch
      ? [
          {
            key: 'branch',
            header: 'Sucursal',
            render: (w: GlobalWaiverRecord) => <span className="text-sm">{waiverBranchLabel(w)}</span>,
          },
        ]
      : []),
    {
      key: 'reason',
      header: 'Motivo que escribió la sucursal',
      cellClassName: 'min-w-[18rem] whitespace-normal',
      render: (w) => <span className="text-sm leading-snug">{w.reason}</span>,
    },
    {
      key: 'who',
      header: 'Lo capturó',
      render: (w) => (
        <span className="text-sm">
          <span className="block">{w.capturedByName || '—'}</span>
          <span className="block whitespace-nowrap text-xs text-muted-foreground">
            {formatDateTimeLocal(w.createdAt, timezone ?? DEFAULT_TIMEZONE)}
          </span>
        </span>
      ),
    },
    {
      key: 'pending',
      header: 'Quedó sin facturar',
      headerClassName: 'text-right',
      cellClassName: 'text-right',
      render: (w) => (
        <span className="text-sm">
          <span className="block font-medium tabular-nums">
            {w.pendingTotal === null ? '—' : formatCurrency(w.pendingTotal)}
          </span>
          <span className="block text-xs text-muted-foreground">
            {waiverTicketsText(w) ?? waiverDayStatusLabel(w.dayStatus)}
          </span>
        </span>
      ),
    },
  ];

  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4 flex items-start gap-3">
          <PencilSquareIcon className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" aria-hidden />
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Días que {showBranch ? 'las sucursales dejaron' : 'la sucursal dejó'} sin facturar, con su motivo
            </h2>
            <p className="text-sm text-muted-foreground">
              Lo escribe la caja cuando, a partir de las 11:00, el sistema le pide la factura global del día anterior y
              decide no emitirla. El día sigue pendiente: se puede emitir después. Toca una fila para abrir ese día.
            </p>
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          getRowKey={(w) => w.id}
          onRowClick={(w) => onPick(w)}
          rowClassName="cursor-pointer"
        />
      </CardContent>
    </Card>
  );
}
