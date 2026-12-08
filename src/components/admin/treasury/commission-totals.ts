// commission-totals.ts — los totales del periodo POR MONEDA en forma de renglones
// (sin React), para la franja compacta de Tesorería › Comisiones. Mismos datos y
// mismos criterios que las tarjetas del Resumen (CommissionKpis): nunca se
// suman monedas mezcladas y el convenio es lo aplicado más lo que falta aplicar.

import type { CommissionSummary } from '@/types/treasury';
import { formatMoney, sortByCurrency, toNumber } from './treasury-format';

export interface CurrencyTotalsRow {
  currency: string;
  /** Comisiones (filas) en esa moneda. */
  count: number;
  subtotal: number;
  iva: number;
  ivaWithholding: number;
  isr: number;
  resico: number;
  /** ISR + ret. IVA + RESICO. */
  fiscalWithheld: number;
  /** Convenios: ya aplicados + por aplicar al pagar. */
  agreements: number;
  agreementsApplied: number;
  agreementsProjected: number;
  net: number;
  toDisperse: number;
  /** Filas sin tasa del periodo (quedan en su moneda guardada). */
  missingRate: number;
}

export interface CommissionTotals {
  rows: CurrencyTotalsRow[];
  /** Los importes vienen por moneda de PAGO (un API viejo solo manda la moneda guardada). */
  byPayoutCurrency: boolean;
  /** Periodo abierto: cifras estimadas que cambian cada 4 h. */
  estimated: boolean;
}

/** Renglones por moneda: MXN primero y el resto en orden alfabético. */
export function commissionTotals(summary: CommissionSummary): CommissionTotals {
  const byPayoutCurrency = Array.isArray(summary.byPayoutCurrency);
  const source = sortByCurrency(summary.byPayoutCurrency ?? summary.byCurrency ?? []);
  return {
    byPayoutCurrency,
    estimated: Boolean(summary.period && !summary.period.isClosed),
    rows: source.map((c) => {
      const agreementsApplied = toNumber(c.companyWithheld);
      const agreementsProjected = toNumber(c.companyWithheldProjected);
      return {
        currency: c.currency,
        count: c.rows ?? 0,
        subtotal: toNumber(c.subtotal),
        iva: toNumber(c.iva),
        ivaWithholding: toNumber(c.ivaWithholding),
        isr: toNumber(c.isr),
        resico: toNumber(c.resico),
        fiscalWithheld: toNumber(c.fiscalWithheld),
        agreements: agreementsApplied + agreementsProjected,
        agreementsApplied,
        agreementsProjected,
        net: toNumber(c.net),
        toDisperse: toNumber(c.toDisperse),
        missingRate: c.missingRate ?? 0,
      };
    }),
  };
}

/**
 * El importe sin repetir el código de la moneda: en un renglón (o una etiqueta)
 * que ya dice «COP», "COP 42,359" se lee mejor como "42,359". Los pesos conservan
 * su "$". Con un código que Intl no conoce (filas migradas) el formato de respaldo
 * lo pone al final y también se quita.
 */
export function amountWithoutCode(amount: number, currency: string): string {
  const code = (currency || 'MXN').trim().toUpperCase();
  const text = formatMoney(amount, code);
  const stripped = text.replace(new RegExp(`^${escapeRegExp(code)}\\s*|\\s*${escapeRegExp(code)}$`, 'g'), '').trim();
  return stripped || text;
}

/** Qué parte del convenio ya se aplicó y cuál falta (mismo texto de las tarjetas del Resumen). */
export function agreementsHint(row: Pick<CurrencyTotalsRow, 'currency' | 'agreementsApplied' | 'agreementsProjected'>): string {
  if (row.agreementsProjected > 0) {
    return `${formatMoney(row.agreementsProjected, row.currency)} por aplicar al pagar · ${formatMoney(row.agreementsApplied, row.currency)} aplicados`;
  }
  return row.agreementsApplied > 0 ? 'Aplicados al pagar' : 'Sin convenios en el periodo';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
