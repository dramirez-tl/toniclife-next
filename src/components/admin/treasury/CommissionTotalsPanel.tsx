'use client';

// CommissionTotalsPanel — los totales del periodo en Tesorería › Comisiones, en
// una franja: lo que se dispersa por moneda (nunca se suman monedas mezcladas).
// «Ver desglose» abre la tabla por moneda (bruto, IVA, retenciones, convenios)
// y el desglose fiscal por régimen. Sustituye ahí a las cuatro tarjetas grandes
// por moneda (7-dic-2026, pedido de Diego: ocupaban mucho espacio y lo
// primordial de esa pantalla es el listado). El Resumen de Tesorería conserva
// sus tarjetas (CommissionKpis). Todo sale de GET /mlm/commissions/summary.

import { useSyncExternalStore } from 'react';
import { ArrowPathIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { CommissionSummary } from '@/types/treasury';
import { RegimeBreakdown, RegimeNoTaxAlert } from './RegimeBreakdown';
import { agreementsHint, amountWithoutCode, commissionTotals, type CommissionTotals } from './commission-totals';
import { treasuryErrorMessage } from './treasury-error';
import { formatInt } from './treasury-format';

// La preferencia «desglose abierto» se recuerda en este navegador. Si el
// almacenamiento no está disponible (ventana privada, bloqueado), vale para la visita.
const PREF_KEY = 'toniclife.tesoreria.comisiones.desglose';
let inMemory: boolean | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readOpen(): boolean {
  if (inMemory !== null) return inMemory;
  try {
    return window.localStorage.getItem(PREF_KEY) === '1';
  } catch {
    return false;
  }
}

function writeOpen(open: boolean) {
  inMemory = open;
  try {
    window.localStorage.setItem(PREF_KEY, open ? '1' : '0');
  } catch {
    // sin almacenamiento: la preferencia dura lo que la visita
  }
  listeners.forEach((listener) => listener());
}

interface CommissionTotalsPanelProps {
  summary: CommissionSummary | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  periodId?: string;
}

const DETAIL_ID = 'commission-totals-detail';

export function CommissionTotalsPanel({ summary, isLoading, error, onRetry, periodId }: CommissionTotalsPanelProps) {
  const open = useSyncExternalStore(subscribe, readOpen, () => false);

  if (isLoading) return <Skeleton className="mb-4 h-14 w-full" />;

  if (!summary) {
    return (
      <Card className="mb-4 gap-0 border-destructive/40 py-0">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
          <span className="text-destructive">
            {treasuryErrorMessage(error, 'No se pudo cargar el resumen del periodo')}
          </span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            <ArrowPathIcon className="mr-2 h-4 w-4" aria-hidden />
            Reintentar
          </Button>
        </CardContent>
      </Card>
    );
  }

  const totals = commissionTotals(summary);
  const hasRows = totals.rows.length > 0;

  return (
    <Card className="mb-4 gap-0 border-border py-0 shadow-sm" data-testid="commission-totals">
      <CardContent className="p-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">A dispersar</h2>
            {totals.estimated && (
              <Badge variant="warning" title="Periodo abierto: cifras estimadas que cambian cada 4 h">
                Estimado
              </Badge>
            )}
          </div>

          {hasRows ? (
            <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-2" aria-label="A dispersar por moneda">
              {totals.rows.map((row) => (
                <li
                  key={row.currency}
                  className="inline-flex items-baseline gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1"
                  title={`${formatInt(row.count)} ${row.count === 1 ? 'comisión' : 'comisiones'} en ${row.currency}`}
                >
                  <span className="font-mono text-[11px] text-muted-foreground">{row.currency}</span>
                  <span className="text-sm font-semibold tabular-nums text-foreground">
                    {amountWithoutCode(row.toDisperse, row.currency)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex-1 text-sm text-muted-foreground">Sin comisiones calculadas en este periodo.</p>
          )}

          {hasRows && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-8 text-primary"
              aria-expanded={open}
              aria-controls={DETAIL_ID}
              onClick={() => writeOpen(!open)}
            >
              {open ? 'Ocultar desglose' : 'Ver desglose'}
              <ChevronDownIcon className={`ml-1 h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
            </Button>
          )}
        </div>

        {/* Este aviso no se esconde con el desglose cerrado. */}
        {summary.allNoTax && (
          <div className="px-4 pb-3">
            <RegimeNoTaxAlert periodId={periodId} />
          </div>
        )}

        {open && hasRows && (
          <div id={DETAIL_ID} className="space-y-5 border-t border-border px-4 py-4">
            <TotalsTable totals={totals} />
            <RegimeBreakdown summary={summary} periodId={periodId} embedded />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const th = 'py-2 pr-3 text-right';
const td = 'py-2 pr-3 text-right tabular-nums';

function TotalsTable({ totals }: { totals: CommissionTotals }) {
  return (
    <section aria-label="Totales del periodo por moneda">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Totales por moneda</h2>
        <p className="text-xs text-muted-foreground">
          {totals.byPayoutCurrency ? 'Importes en la moneda de pago. ' : ''}
          Nunca se suman monedas distintas. A dispersar = bruto + IVA − retenciones − convenios.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <th className="py-2 pr-3">Moneda</th>
              <th className={th}>Comisiones</th>
              <th className={th}>Bruto</th>
              <th className={th}>IVA</th>
              <th className={th}>Ret. IVA</th>
              <th className={th}>ISR</th>
              <th className={th}>RESICO</th>
              <th className={th}>Convenios</th>
              <th className="py-2 text-right">A dispersar</th>
            </tr>
          </thead>
          <tbody>
            {totals.rows.map((row) => {
              const money = (amount: number) => amountWithoutCode(amount, row.currency);
              const minus = (amount: number) => (amount > 0 ? `− ${money(amount)}` : '—');
              return (
                <tr key={row.currency} className="border-b border-border last:border-0">
                  <td className="py-2 pr-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-mono">
                        {row.currency}
                      </Badge>
                      {row.missingRate > 0 && (
                        <Badge
                          variant="warning"
                          title="Filas sin tasa del periodo: se muestran en su moneda guardada"
                        >
                          {formatInt(row.missingRate)} sin tasa
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className={td}>{formatInt(row.count)}</td>
                  <td className={td}>{money(row.subtotal)}</td>
                  <td className={`${td} text-blue-700`}>{row.iva > 0 ? `+ ${money(row.iva)}` : '—'}</td>
                  <td className={`${td} text-destructive`}>{minus(row.ivaWithholding)}</td>
                  <td className={`${td} text-destructive`}>{minus(row.isr)}</td>
                  <td className={`${td} text-destructive`}>{minus(row.resico)}</td>
                  <td className={`${td} text-destructive`} title={agreementsHint(row)}>
                    {minus(row.agreements)}
                  </td>
                  <td className="py-2 text-right font-semibold tabular-nums text-foreground">
                    {money(row.toDisperse)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
