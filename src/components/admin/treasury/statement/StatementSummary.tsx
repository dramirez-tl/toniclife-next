'use client';

// StatementSummary — arriba del estado de cuenta: lo ganado, lo pagado y lo que falta por
// pagar, POR MONEDA (nunca se suman monedas), y si al distribuidor se le puede timbrar su
// recibo de nómina. Las cifras son las del API: aquí no se recalcula dinero. Con movimientos
// manuales lo pendiente puede llegar en negativo: se enseña como «Pagado de más».

import Link from 'next/link';
import { CheckCircleIcon, ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { hasEstimate, payrollNote, regimeLabel, showsHeld, sortedTotals } from '@/lib/treasury/distributor-statement';
import { ledgerTotalsNote, pendingTotalView } from '@/lib/treasury/statement-movements';
import type { DistributorStatement } from '@/types/distributor-statement';
import { formatMoney } from '../treasury-format';

function Stat({ label, value, hint, valueClassName }: { label: string; value: string; hint: string; valueClassName?: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/30 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${valueClassName ?? 'text-foreground'}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export function StatementSummary({ statement }: { statement: DistributorStatement }) {
  const totals = sortedTotals(statement.totals);
  const note = payrollNote(statement.customer);
  const NoteIcon = note.tone === 'ok' ? CheckCircleIcon : note.tone === 'warn' ? ExclamationTriangleIcon : InformationCircleIcon;
  const noteColor = note.tone === 'ok' ? 'text-green-700' : note.tone === 'warn' ? 'text-amber-700' : 'text-muted-foreground';
  const ledgerNote = ledgerTotalsNote(statement);

  return (
    <div className="space-y-3">
      {totals.map((t) => {
        const currency = (t.currencyCode || 'MXN').trim().toUpperCase();
        const held = showsHeld(t);
        const pending = pendingTotalView(t.pending);
        return (
          <Card key={currency} className="py-4" data-testid={`statement-totals-${currency}`}>
            <CardContent className="flex flex-col gap-3 px-4 lg:flex-row lg:items-stretch">
              <div className="flex items-center lg:w-16 lg:justify-center">
                <Badge variant="outline" className="font-mono" title="Moneda de estos importes">
                  {currency}
                </Badge>
              </div>
              <div className={`grid flex-1 gap-3 sm:grid-cols-2 ${held ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
                <Stat label="Ganado" value={formatMoney(t.earned, currency)} hint="Comisiones de periodos cerrados y bonos" />
                <Stat label="Pagado" value={formatMoney(t.paid, currency)} hint="Con pago registrado" valueClassName="text-green-700" />
                <Stat
                  label={pending.label}
                  value={formatMoney(pending.amount, currency)}
                  hint={pending.hint}
                  valueClassName={pending.overpaid ? 'text-red-700' : 'text-amber-700'}
                />
                {held && (
                  <Stat
                    label="Apartado"
                    value={formatMoney(t.held, currency)}
                    hint="Bonos retenidos por falta de régimen fiscal"
                    valueClassName="text-primary"
                  />
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}

      {ledgerNote && (
        <p className="text-xs text-muted-foreground" data-testid="statement-ledger-note">
          {ledgerNote}
        </p>
      )}

      {hasEstimate(statement) && (
        <p className="text-xs text-muted-foreground">
          La comisión del periodo en curso es un estimado: cambia con cada cálculo y no entra en estos totales.
        </p>
      )}

      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-md border border-border bg-card px-4 py-3 text-sm" data-testid="statement-payroll-note">
        <Badge variant="secondary" title="Régimen fiscal con el que se le calculan comisiones y bonos">
          Régimen: {regimeLabel(statement.customer.commissionRegime)}
        </Badge>
        {/* Con ancho mínimo: en pantallas angostas baja a su propio renglón en vez de apretarse palabra por palabra. */}
        <div className={`flex min-w-[min(100%,16rem)] flex-1 items-start gap-2 ${noteColor}`}>
          <NoteIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p>{note.text}</p>
            {note.missing.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                {note.missing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {note.tone === 'warn' && (
          <Link
            href={`/admin/distribuidores/${encodeURIComponent(statement.customer.id)}?tab=datos-pago`}
            className="text-sm font-medium text-primary hover:underline"
          >
            Ver datos de pago
          </Link>
        )}
      </div>
    </div>
  );
}

export default StatementSummary;
