'use client';

// StatementCedeaTable — «Bono CEDEA» del estado de cuenta: los pagos del bono mensual que
// Tesorería registró a nombre de este distribuidor (dueño de CEDEA), con su recibo.
// Solo aparece cuando hay renglones. Solo consulta.

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cedeaReceiptView } from '@/lib/treasury/distributor-statement';
import type { StatementCedeaBonus } from '@/types/distributor-statement';
import { formatDateOnly, formatMoney } from '../treasury-format';
import { StatementReceiptCell } from './StatementReceiptCell';

const HEAD = 'text-xs font-medium uppercase tracking-wide text-muted-foreground';

export function StatementCedeaTable({ rows }: { rows: StatementCedeaBonus[] }) {
  if (rows.length === 0) return null;
  return (
    <div data-testid="statement-cedea">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={HEAD}>CEDEA</TableHead>
            <TableHead className={HEAD}>Periodo</TableHead>
            <TableHead className={`${HEAD} text-right`}>Bono</TableHead>
            <TableHead className={`${HEAD} text-right`}>ISR</TableHead>
            <TableHead className={`${HEAD} text-right`}>Neto</TableHead>
            <TableHead className={HEAD}>Pago</TableHead>
            <TableHead className={HEAD}>Recibo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const currency = (row.currencyCode || 'MXN').trim().toUpperCase();
            return (
              <TableRow key={row.paymentId}>
                <TableCell className="align-top">
                  <p className="font-medium text-foreground">{row.branchName ?? '—'}</p>
                  {row.branchCode && <p className="font-mono text-xs text-muted-foreground">{row.branchCode}</p>}
                </TableCell>
                <TableCell className="align-top text-sm">{row.periodName ?? '—'}</TableCell>
                <TableCell className="text-right align-top tabular-nums">{formatMoney(row.subtotal, currency)}</TableCell>
                <TableCell className="text-right align-top text-muted-foreground tabular-nums">
                  {row.isr > 0 ? `−${formatMoney(row.isr, currency)}` : '—'}
                </TableCell>
                <TableCell className="text-right align-top font-semibold tabular-nums">{formatMoney(row.net, currency)}</TableCell>
                <TableCell className="align-top whitespace-normal">
                  {row.paidAt ? (
                    <div className="space-y-0.5 text-xs">
                      <p className="text-sm text-foreground">{formatDateOnly(row.paidAt)}</p>
                      {row.reference && <p className="text-muted-foreground">Ref. {row.reference}</p>}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="align-top whitespace-normal">
                  <StatementReceiptCell view={cedeaReceiptView(row)} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default StatementCedeaTable;
