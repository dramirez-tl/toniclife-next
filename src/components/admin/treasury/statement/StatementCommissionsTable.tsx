'use client';

// StatementCommissionsTable — «Comisiones por periodo» del estado de cuenta: qué generó en
// cada periodo, si ya se pagó (cuándo y con qué referencia) y su recibo. Los últimos 12
// periodos a la vista; el resto tras «Ver todos los periodos». Solo consulta. La comisión que cubre
// un recibo libre lleva la marca «Cubierto por recibo libre» (baja a ese recibo) y el estatus del
// comprobante de ESE recibo.

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  VISIBLE_PERIODS,
  commissionAmounts,
  commissionBucketView,
  commissionLink,
  commissionPaymentView,
  commissionReceiptView,
  exchangeRateLabel,
  regimeLabel,
  splitCommissions,
  taxParts,
} from '@/lib/treasury/distributor-statement';
import { coveredReceiptView } from '@/lib/treasury/statement-movements';
import type { StatementCommission, StatementFreeReceipt } from '@/types/distributor-statement';
import { COMMISSION_TYPE_LABELS, formatDateOnly, formatMoney } from '../treasury-format';
import { StatementFreeReceiptMark } from './StatementFreeReceiptMark';
import { StatementReceiptCell } from './StatementReceiptCell';

const HEAD = 'text-xs font-medium uppercase tracking-wide text-muted-foreground';

/** «ISR −$223.20 · …» o una raya cuando el régimen no lleva impuestos. */
export function TaxesText({ row, currency }: { row: Parameters<typeof taxParts>[0]; currency: string }) {
  const parts = taxParts(row);
  if (parts.length === 0) return <span className="text-muted-foreground">—</span>;
  // Cada impuesto va entero en su renglón: solo se parte ENTRE impuestos, nunca entre el signo y el importe.
  return (
    <span className="text-xs text-muted-foreground tabular-nums">
      {parts.map((p, i) => (
        <Fragment key={p.label}>
          {i > 0 && ' · '}
          <span className="whitespace-nowrap">
            {p.label} {p.sign === '+' ? '+' : '−'}
            {formatMoney(p.amount, currency)}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function PaymentCell({ row }: { row: StatementCommission }) {
  const view = commissionPaymentView(row);
  if (view.kind === 'none') {
    const text = row.bucket === 'pending' ? 'Sin pago registrado' : row.bucket === 'estimate' ? 'Se define al cierre del periodo' : '—';
    return <span className="text-xs text-muted-foreground">{text}</span>;
  }
  return (
    <div className="space-y-0.5 text-xs">
      <p className="whitespace-nowrap text-sm text-foreground">
        {view.kind === 'deposit_only' ? 'Depósito registrado ' : ''}
        {formatDateOnly(view.date)}
        {view.method ? ` · ${view.method}` : ''}
      </p>
      {view.reference && <p className="whitespace-nowrap text-muted-foreground">Ref. {view.reference}</p>}
      {view.deposited !== null && (
        <p className="text-muted-foreground tabular-nums">Depositado {formatMoney(view.deposited, row.currencyCode)}</p>
      )}
      {view.withheld > 0 && (
        <p className="text-orange-700 tabular-nums" title="Retención por convenio con la empresa (Tesorería › Retenciones)">
          Retención por convenio −{formatMoney(view.withheld, row.currencyCode)}
        </p>
      )}
      {view.payout && (
        <p className="text-muted-foreground tabular-nums" title="Se dispersó en otra moneda">
          Pagado como {formatMoney(view.payout.amount, view.payout.currencyCode)}
        </p>
      )}
      {view.kind === 'deposit_only' && (
        <p className="text-amber-700" title="Tesorería registró el depósito para su recibo, pero la comisión sigue sin marcarse como pagada">
          Aún no pasa a «Pagada» en Tesorería › Comisiones
        </p>
      )}
    </div>
  );
}

export function StatementCommissionsTable({
  rows,
  customerNumber,
  freeReceipts,
}: {
  rows: StatementCommission[];
  customerNumber: string;
  /** Recibos libres del estado de cuenta: de ahí sale el comprobante de una comisión cubierta. */
  freeReceipts?: StatementFreeReceipt[];
}) {
  const [showAll, setShowAll] = useState(false);
  const { recent, older } = splitCommissions(rows);
  const visible = showAll ? [...recent, ...older] : recent;

  if (rows.length === 0) {
    return <p className="px-1 py-4 text-sm text-muted-foreground">Sin comisiones registradas.</p>;
  }

  return (
    <div className="space-y-3" data-testid="statement-commissions">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={HEAD}>Periodo</TableHead>
            <TableHead className={HEAD}>Régimen</TableHead>
            <TableHead className={`${HEAD} text-right`}>Subtotal</TableHead>
            <TableHead className={HEAD}>Impuestos</TableHead>
            <TableHead className={`${HEAD} text-right`}>Neto</TableHead>
            <TableHead className={HEAD}>Estatus</TableHead>
            <TableHead className={HEAD}>Pago</TableHead>
            <TableHead className={HEAD}>Recibo</TableHead>
            <TableHead className={HEAD}>
              <span className="sr-only">Abrir en Tesorería</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row) => {
            const status = commissionBucketView(row);
            const currency = (row.currencyCode || 'MXN').trim().toUpperCase();
            const amounts = commissionAmounts(row);
            const href = commissionLink(row, customerNumber);
            const typeLabel = row.commissionType && row.commissionType !== 'mlm' ? (COMMISSION_TYPE_LABELS[row.commissionType] ?? row.commissionType) : null;
            return (
              <TableRow key={row.commissionId} className={row.bucket === 'cancelled' ? 'opacity-60' : undefined}>
                <TableCell className="align-top">
                  <p className="font-medium text-foreground">{row.periodName}</p>
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {typeLabel && <span>{typeLabel}</span>}
                    {row.source === 'legacy' && (
                      <span className="text-[10px] uppercase tracking-wide" title="Comisión importada del sistema anterior (periodos hasta septiembre 2026)">
                        sistema anterior
                      </span>
                    )}
                  </p>
                </TableCell>
                <TableCell className="align-top text-sm">{regimeLabel(row.taxRegime)}</TableCell>
                <TableCell className="text-right align-top tabular-nums">{formatMoney(amounts.subtotal, amounts.currency)}</TableCell>
                <TableCell className="align-top whitespace-normal">
                  <TaxesText row={row} currency={currency} />
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  <p className="font-semibold">{formatMoney(amounts.net, amounts.currency)}</p>
                  {amounts.stored && (
                    <p
                      className="text-[11px] font-normal text-muted-foreground"
                      title="El sistema guarda esta comisión en pesos; se paga en la moneda del distribuidor al tipo de cambio del periodo."
                    >
                      {formatMoney(amounts.stored.net, amounts.stored.currency)} {amounts.stored.currency} · TC {exchangeRateLabel(amounts.stored.rate)}
                    </p>
                  )}
                  {amounts.rateMissing && (
                    <p className="text-[11px] font-normal text-amber-700" title="Falta el tipo de cambio de este periodo para su moneda de pago: se muestra en la moneda en que se guarda.">
                      Sin tipo de cambio del periodo
                    </p>
                  )}
                </TableCell>
                <TableCell className="align-top">
                  <Badge variant={status.tone} title={status.hint || undefined} aria-label={status.label}>
                    {status.badge}
                  </Badge>
                  {status.sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{status.sub}</p>}
                </TableCell>
                <TableCell className="align-top whitespace-normal">
                  <PaymentCell row={row} />
                </TableCell>
                <TableCell className="align-top whitespace-normal">
                  <div className="flex flex-col items-start gap-1">
                    {row.freeReceiptId ? <StatementFreeReceiptMark receiptId={row.freeReceiptId} /> : null}
                    <StatementReceiptCell view={coveredReceiptView(row.freeReceiptId, freeReceipts) ?? commissionReceiptView(row)} />
                  </div>
                </TableCell>
                <TableCell className="align-top text-right">
                  {href && (
                    <Link
                      href={href}
                      // En otra pestaña (Sistemas, 7-dic-2026): Tesorería no pierde el estado de cuenta que está revisando.
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      title="Abrir este periodo en Tesorería › Comisiones, buscando al distribuidor (se abre en otra pestaña)"
                    >
                      Tesorería
                      <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {older.length > 0 && (
        <Button variant="outline" size="sm" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
          {showAll ? `Ver solo los últimos ${VISIBLE_PERIODS} periodos` : `Ver todos los periodos (${older.length} más)`}
        </Button>
      )}
    </div>
  );
}

export default StatementCommissionsTable;
