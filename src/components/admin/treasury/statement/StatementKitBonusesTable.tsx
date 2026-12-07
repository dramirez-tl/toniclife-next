'use client';

// StatementKitBonusesTable — «Bonos de inscripción» del estado de cuenta: un renglón por
// grupo como lo paga Tesorería (por semana mientras está por pagar; por depósito una vez
// pagado), con su pago y su comprobante. Cada renglón se abre para ver a los inscritos
// (número, kit, fecha de compra y folio). Solo consulta. El grupo que pagó un recibo libre lleva la
// marca «Cubierto por recibo libre» (baja a ese recibo) y el estatus del comprobante de ESE recibo.

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { ArrowTopRightOnSquareIcon, ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  kitBonusGroupTitle,
  kitBonusLink,
  kitBonusReceiptView,
  kitBonusStatusView,
  regimeLabel,
  sortKitBonuses,
} from '@/lib/treasury/distributor-statement';
import { coveredReceiptView } from '@/lib/treasury/statement-movements';
import type { StatementFreeReceipt, StatementKitBonusGroup } from '@/types/distributor-statement';
import { formatDateOnly, formatInt, formatMoney } from '../treasury-format';
import { TaxesText } from './StatementCommissionsTable';
import { StatementFreeReceiptMark } from './StatementFreeReceiptMark';
import { StatementReceiptCell } from './StatementReceiptCell';

const HEAD = 'text-xs font-medium uppercase tracking-wide text-muted-foreground';

function GroupTitle({ group }: { group: StatementKitBonusGroup }) {
  const title = kitBonusGroupTitle(group);
  const sub = `${regimeLabel(group.regime)} · ${(group.currencyCode || 'MXN').trim().toUpperCase()}`;
  let main = 'Sin fecha';
  let detail: string | null = null;
  if (title.kind === 'week') {
    main = `Semana ${formatDateOnly(title.from)} — ${formatDateOnly(title.to)}`;
  } else if (title.kind === 'paid') {
    main = `Pagados el ${formatDateOnly(title.date)}`;
    if (title.purchases) {
      detail =
        title.purchases.from === title.purchases.to
          ? `Compra del ${formatDateOnly(title.purchases.from)}`
          : `Compras del ${formatDateOnly(title.purchases.from)} al ${formatDateOnly(title.purchases.to)}`;
    }
  } else if (title.kind === 'purchases') {
    main =
      title.from === title.to
        ? `Compra del ${formatDateOnly(title.from)}`
        : `Compras del ${formatDateOnly(title.from)} al ${formatDateOnly(title.to)}`;
  }
  return (
    <div>
      <p className="font-medium text-foreground">{main}</p>
      <p className="text-xs text-muted-foreground">{detail ? `${detail} · ${sub}` : sub}</p>
    </div>
  );
}

function PaymentCell({ group }: { group: StatementKitBonusGroup }) {
  if (group.status === 'paid') {
    return (
      <div className="space-y-0.5 whitespace-nowrap text-xs">
        <p className="text-sm text-foreground">{formatDateOnly(group.paidAt)}</p>
        {group.paymentReference && <p className="text-muted-foreground">Ref. {group.paymentReference}</p>}
      </div>
    );
  }
  const text =
    group.status === 'pending'
      ? 'Sin pago registrado'
      : group.status === 'held'
        ? (group.holdReason ?? '').trim().toUpperCase() === 'REGIME_MISSING'
          ? 'Falta su régimen fiscal'
          : (group.holdMessage ?? '').trim() || 'No se paga mientras esté apartado'
        : '—';
  return <span className="whitespace-nowrap text-xs text-muted-foreground">{text}</span>;
}

function ItemsTable({ group }: { group: StatementKitBonusGroup }) {
  const currency = (group.currencyCode || 'MXN').trim().toUpperCase();
  if (group.items.length === 0) {
    return <p className="px-2 py-2 text-xs text-muted-foreground">Sin detalle de inscritos.</p>;
  }
  return (
    <div className="rounded-md border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2 font-medium">Inscrito</th>
            <th className="px-3 py-2 font-medium">Kit</th>
            <th className="px-3 py-2 font-medium">Compra</th>
            <th className="px-3 py-2 font-medium">Folio</th>
            <th className="px-3 py-2 text-right font-medium">Bono</th>
            <th className="px-3 py-2 text-right font-medium">Neto</th>
          </tr>
        </thead>
        <tbody>
          {group.items.map((item) => (
            <tr key={item.itemId} className="border-b border-border last:border-0">
              <td className="px-3 py-2 font-mono text-xs">{item.buyerNumber}</td>
              <td className="px-3 py-2">
                <span className="font-mono text-xs">{item.kitCode}</span>
                {item.kitType && <span className="ml-1.5 text-xs text-muted-foreground">{item.kitType}</span>}
              </td>
              <td className="px-3 py-2 text-xs">{formatDateOnly(item.purchaseDate)}</td>
              <td className="px-3 py-2 font-mono text-xs">{item.documentNumber ?? '—'}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatMoney(item.subtotal, currency)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatMoney(item.net, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatementKitBonusesTable({
  groups,
  customerNumber,
  freeReceipts,
}: {
  groups: StatementKitBonusGroup[];
  customerNumber: string;
  /** Recibos libres del estado de cuenta: de ahí sale el comprobante de un grupo cubierto. */
  freeReceipts?: StatementFreeReceipt[];
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const sorted = sortKitBonuses(groups);
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (sorted.length === 0) {
    return <p className="px-1 py-4 text-sm text-muted-foreground">Sin bonos de inscripción en este rango.</p>;
  }

  return (
    <div data-testid="statement-kit-bonuses">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={HEAD}>
              <span className="sr-only">Ver inscritos</span>
            </TableHead>
            <TableHead className={HEAD}>Grupo</TableHead>
            <TableHead className={`${HEAD} text-right`}>Bonos</TableHead>
            <TableHead className={`${HEAD} text-right`}>Subtotal</TableHead>
            <TableHead className={HEAD}>Impuestos</TableHead>
            <TableHead className={`${HEAD} text-right`}>Neto</TableHead>
            <TableHead className={HEAD}>Estatus</TableHead>
            <TableHead className={HEAD}>Pago</TableHead>
            <TableHead className={HEAD}>Comprobante</TableHead>
            <TableHead className={HEAD}>
              <span className="sr-only">Abrir en Tesorería</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((group) => {
            const status = kitBonusStatusView(group);
            const currency = (group.currencyCode || 'MXN').trim().toUpperCase();
            const isOpen = open.has(group.key);
            const href = kitBonusLink(group, customerNumber);
            const panelId = `statement-bonus-${group.key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            return (
              <Fragment key={group.key}>
                <TableRow>
                  <TableCell className="w-8 align-top">
                    <button
                      type="button"
                      onClick={() => toggle(group.key)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      title={isOpen ? 'Ocultar inscritos' : 'Ver inscritos'}
                    >
                      {isOpen ? <ChevronDownIcon className="h-4 w-4" aria-hidden /> : <ChevronRightIcon className="h-4 w-4" aria-hidden />}
                      <span className="sr-only">{isOpen ? 'Ocultar inscritos' : 'Ver inscritos'}</span>
                    </button>
                  </TableCell>
                  <TableCell className="align-top">
                    <GroupTitle group={group} />
                  </TableCell>
                  <TableCell className="text-right align-top tabular-nums">{formatInt(group.bonuses)}</TableCell>
                  <TableCell className="text-right align-top tabular-nums">{formatMoney(group.subtotal, currency)}</TableCell>
                  <TableCell className="align-top whitespace-normal">
                    <TaxesText row={group} currency={currency} />
                  </TableCell>
                  <TableCell className="text-right align-top font-semibold tabular-nums">{formatMoney(group.net, currency)}</TableCell>
                  <TableCell className="align-top">
                    <Badge variant={status.tone} title={status.hint || undefined}>
                      {status.label}
                    </Badge>
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    <PaymentCell group={group} />
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    <div className="flex flex-col items-start gap-1">
                      {group.freeReceiptId ? <StatementFreeReceiptMark receiptId={group.freeReceiptId} /> : null}
                      <StatementReceiptCell view={coveredReceiptView(group.freeReceiptId, freeReceipts) ?? kitBonusReceiptView(group)} />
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
                        title="Abrir estas fechas en Tesorería › Bono de inscripción, buscando al patrocinador (se abre en otra pestaña)"
                      >
                        Tesorería
                        <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden />
                      </Link>
                    )}
                  </TableCell>
                </TableRow>
                {isOpen && (
                  <TableRow id={panelId} className="bg-muted/30 hover:bg-muted/30">
                    <TableCell />
                    <TableCell colSpan={9} className="whitespace-normal pb-4">
                      <ItemsTable group={group} />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export default StatementKitBonusesTable;
