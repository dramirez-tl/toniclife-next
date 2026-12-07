// current-period-estimate.ts — Comisión del periodo EN CURSO «al último cálculo» (lógica PURA, cubierta por vitest).
//
// Autorización (vía Sistemas, 7-dic-2026): el distribuidor ya puede ver la comisión calculada del periodo
// corriente, como la ve el admin en su ficha («Comisión del periodo · al último cálculo»). Antes el portal
// la escondía hasta el cierre.
//
// El API recalcula el periodo abierto varias veces al día (cron `current-period-estimate`: borra y vuelve a
// crear las comisiones del periodo) y ya las entrega en GET /mlm/commissions/customer/:id?periodId=…, en la
// moneda del distribuidor. Aquí solo se interpreta esa respuesta: no se calcula dinero en el navegador.

import type { Commission, CommissionSummary } from '@/types/commissions';

export interface CurrentPeriodEstimate {
  /** Hay al menos una comisión calculada en el periodo. */
  exists: boolean;
  /** Neto con su régimen fiscal (la cifra que el admin llama «comisión del periodo»). */
  net: number;
  /** Comisión antes de impuestos. */
  subtotal: number;
  iva: number;
  ivaWithholding: number;
  isr: number;
  resico: number;
  /** Retención por convenio con la empresa (Tesorería); 0 si no tiene. */
  companyWithholdings: number;
  /** La retención aún no se aplica: se hará efectiva al pagar. */
  withholdingsProjected: boolean;
  /** Neto menos la retención por convenio. */
  netToDeposit: number;
  /** Régimen fiscal cuando todas las comisiones comparten el mismo; si no, null. */
  taxRegime: string | null;
  /** Moneda REAL de los montos (la que etiqueta el API por fila); null si no se sabe. */
  currencyCode: string | null;
  /** Fecha y hora del último cálculo (ISO); null si no hay comisiones. */
  calculatedAt: string | null;
}

const EMPTY: CurrentPeriodEstimate = {
  exists: false,
  net: 0,
  subtotal: 0,
  iva: 0,
  ivaWithholding: 0,
  isr: 0,
  resico: 0,
  companyWithholdings: 0,
  withholdingsProjected: false,
  netToDeposit: 0,
  taxRegime: null,
  currencyCode: null,
  calculatedAt: null,
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Monto del API (texto o número) a número; lo que no sea un número válido cuenta como 0. */
export function toAmount(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/** El valor que comparten TODAS las filas (sin espacios), o null si difieren o no hay filas. */
function sharedValue(rows: readonly Commission[], pick: (row: Commission) => string | null | undefined): string | null {
  const values = new Set(rows.map((row) => (pick(row) ?? '').trim()));
  if (values.size !== 1) return null;
  const [only] = values;
  return only || null;
}

/**
 * Fecha del último cálculo: el motor borra y vuelve a crear las comisiones del periodo abierto en cada
 * corrida, así que la más reciente de sus fechas de creación es cuándo se calcularon.
 */
export function lastCalculationAt(rows: readonly Commission[] | null | undefined): string | null {
  let latest: number | null = null;
  for (const row of rows ?? []) {
    const time = Date.parse(row.createdAt);
    if (Number.isFinite(time) && (latest === null || time > latest)) latest = time;
  }
  return latest === null ? null : new Date(latest).toISOString();
}

/** Interpreta la respuesta del API (sin filtros de tipo ni estado) como el estimado del periodo en curso. */
export function currentPeriodEstimate(
  response: { data?: readonly Commission[] | null; summary?: CommissionSummary | null } | null | undefined,
): CurrentPeriodEstimate {
  const rows = response?.data ?? [];
  const summary = response?.summary;
  if (!summary) return EMPTY;
  const exists = rows.length > 0 || (summary.transactionCount ?? 0) > 0;
  if (!exists) return EMPTY;

  const net = toAmount(summary.totalNetMxn);
  const companyWithholdings = toAmount(summary.companyWithholdings);
  return {
    exists: true,
    net,
    subtotal: toAmount(summary.totalSubtotalMxn),
    iva: toAmount(summary.totalIva),
    ivaWithholding: toAmount(summary.totalIvaWithholding),
    isr: toAmount(summary.totalIsr),
    resico: toAmount(summary.totalResico),
    companyWithholdings,
    withholdingsProjected: summary.withholdingsProjected === true,
    netToDeposit:
      summary.netAfterWithholdings != null && summary.netAfterWithholdings !== ''
        ? toAmount(summary.netAfterWithholdings)
        : round2(net - companyWithholdings),
    taxRegime: sharedValue(rows, (row) => row.taxRegime),
    currencyCode: sharedValue(rows, (row) => row.currencyCode)?.toUpperCase() ?? null,
    calculatedAt: lastCalculationAt(rows),
  };
}

/**
 * Qué enseña la cifra de «Comisiones» del inicio del portal:
 *  - `past`     → un periodo ya cerrado: su comisión definitiva.
 *  - `estimate` → el periodo en curso ya tiene comisión calculada: se muestra «al último cálculo».
 *  - `previous` → el periodo en curso aún no tiene comisión: se muestra lo cobrado en el último cierre.
 *  - `none`     → periodo en curso sin comisión y sin cierre anterior que mostrar.
 * El resumen del inicio no dice cuántas comisiones hay, solo el total: una comisión en cero cuenta como
 * «aún sin comisión».
 */
export type HomeCommissionTile = 'past' | 'estimate' | 'previous' | 'none';

export function homeCommissionTile(input: {
  isCurrentShown: boolean;
  currentTotalNet: number;
  previousNet: number | null;
  previousName: string | null | undefined;
}): HomeCommissionTile {
  if (!input.isCurrentShown) return 'past';
  if (Number.isFinite(input.currentTotalNet) && input.currentTotalNet > 0) return 'estimate';
  return input.previousNet != null && !!input.previousName ? 'previous' : 'none';
}

/** Regímenes con etiqueta propia en el portal; cualquier otro se muestra sin nombre de régimen. */
export const KNOWN_TAX_REGIMES = ['SIN_IMPUESTO', 'FIC', 'RESICO', 'MORAL', 'FRONTERIZA', 'ASIMILADOS'] as const;
export type KnownTaxRegime = (typeof KNOWN_TAX_REGIMES)[number];

export function knownTaxRegime(code: string | null | undefined): KnownTaxRegime | null {
  const upper = (code ?? '').trim().toUpperCase();
  return (KNOWN_TAX_REGIMES as readonly string[]).includes(upper) ? (upper as KnownTaxRegime) : null;
}
