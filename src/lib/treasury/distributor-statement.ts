// distributor-statement.ts — Reglas PURAS del «Estado de cuenta» del distribuidor
// (ficha del admin › pestaña Estado de cuenta; Tesorería, 7-dic-2026). Sin React ni
// DOM, cubierto por vitest.
//
// Etapa 1 = solo consulta. Aquí se decide cómo se NOMBRA y se ORDENA lo que manda
// GET /mlm/statements/:customerId; el dinero (importes y totales por moneda) viene
// calculado del API y no se recalcula en el navegador.

import type {
  DistributorStatement,
  StatementCedeaBonus,
  StatementCommission,
  StatementCustomer,
  StatementKitBonusGroup,
  StatementKitBonusItem,
  StatementReceipt,
  StatementTotals,
} from '@/types/distributor-statement';

// ── Quién ve la pestaña ────────────────────────────────────────────────────

/** Permiso con el que Tesorería registra pagos y timbra recibos: el mismo que pide el API. */
export const STATEMENT_PERMISSION = 'commissions:validate';

/**
 * ¿Esta sesión ve la pestaña «Estado de cuenta»? Misma regla que el resto del admin:
 * super_admin siempre, comodines `commissions:*` / `*`, o el permiso exacto.
 */
export function canSeeStatement(
  permissions: readonly string[] | null | undefined,
  roles: readonly string[] | null | undefined,
): boolean {
  if ((roles ?? []).includes('super_admin')) return true;
  const perms = permissions ?? [];
  return (
    perms.includes(STATEMENT_PERMISSION) ||
    perms.includes('commissions:*') ||
    perms.includes('*') ||
    perms.includes('*:*')
  );
}

// ── Etiquetas comunes ──────────────────────────────────────────────────────

/** Variantes del Badge de shadcn usadas en el estado de cuenta. */
export type StatementTone = 'secondary' | 'success' | 'info' | 'warning' | 'destructive' | 'outline';

const upper = (value: string | null | undefined): string => (value ?? '').trim().toUpperCase();

const REGIME_LABELS: Record<string, string> = {
  SIN_IMPUESTO: 'Sin impuestos',
  FIC: 'FIC',
  RESICO: 'RESICO',
  MORAL: 'Persona moral',
  FRONTERIZA: 'Zona fronteriza',
  ASIMILADOS: 'Asimilados',
};

/** Régimen de comisión en palabras; «Sin régimen» si no tiene y el código tal cual si es otro. */
export function regimeLabel(code: string | null | undefined): string {
  const key = upper(code);
  if (!key) return 'Sin régimen';
  return REGIME_LABELS[key] ?? key;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  transfer: 'Transferencia',
  check: 'Cheque',
  cash: 'Efectivo',
  ecommerce_credit: 'Saldo en tienda',
};

export function paymentMethodLabel(method: string | null | undefined): string | null {
  const key = (method ?? '').trim().toLowerCase();
  if (!key) return null;
  return PAYMENT_METHOD_LABELS[key] ?? method!.trim();
}

/** Primeros 8 caracteres del folio fiscal (como en las demás pantallas de Tesorería). */
export const shortUuid = (uuid: string | null | undefined): string => (uuid ?? '').trim().slice(0, 8);

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
};

// ── Resumen por moneda ─────────────────────────────────────────────────────

/** Totales en orden estable: pesos primero y después alfabético. No suma monedas. */
export function sortedTotals(totals: readonly StatementTotals[] | null | undefined): StatementTotals[] {
  return [...(totals ?? [])].sort((a, b) => {
    const ca = upper(a.currencyCode);
    const cb = upper(b.currencyCode);
    if (ca === cb) return 0;
    if (ca === 'MXN') return -1;
    if (cb === 'MXN') return 1;
    return ca.localeCompare(cb);
  });
}

/** «Apartado» solo se enseña cuando hay algo apartado en esa moneda. */
export const showsHeld = (totals: StatementTotals): boolean => num(totals.held) > 0;

/** ¿Hay una comisión del periodo en curso? (es un estimado y va fuera de los totales). */
export const hasEstimate = (statement: Pick<DistributorStatement, 'commissions'>): boolean =>
  (statement.commissions ?? []).some((c) => c.bucket === 'estimate');

/** Sin nada que mostrar: ni comisiones, ni bonos de inscripción, ni bono CEDEA. */
export function statementIsEmpty(
  statement: Pick<DistributorStatement, 'commissions' | 'kitBonuses' | 'cedeaBonuses'>,
): boolean {
  return (
    (statement.commissions ?? []).length === 0 &&
    (statement.kitBonuses ?? []).length === 0 &&
    (statement.cedeaBonuses ?? []).length === 0
  );
}

// ── Datos para el recibo de nómina ─────────────────────────────────────────

export interface PayrollNote {
  tone: 'ok' | 'warn' | 'muted';
  text: string;
  /** Lo que falta, con las palabras del API (las mismas del panel «Datos del recibo»). */
  missing: string[];
}

/**
 * Renglón «¿se le puede timbrar su recibo de nómina?». Solo los ASIMILADOS en pesos
 * llevan recibo de la empresa; los demás regímenes dicen por qué no.
 */
export function payrollNote(customer: Pick<StatementCustomer, 'commissionRegime' | 'currencyCode' | 'payrollReady' | 'payrollMissing'>): PayrollNote {
  const regime = upper(customer.commissionRegime);
  if (!regime) {
    return {
      tone: 'warn',
      text: 'No tiene régimen fiscal de comisión asignado: sus bonos quedan apartados y no se le puede timbrar hasta asignarlo.',
      missing: [],
    };
  }
  if (regime === 'SIN_IMPUESTO') {
    return { tone: 'muted', text: 'Cobra sin impuestos: no lleva comprobante fiscal.', missing: [] };
  }
  if (regime !== 'ASIMILADOS') {
    return {
      tone: 'muted',
      text: `Cobra como ${regimeLabel(regime)}: emite su propia factura, no lleva recibo de nómina.`,
      missing: [],
    };
  }
  if (upper(customer.currencyCode) && upper(customer.currencyCode) !== 'MXN') {
    return { tone: 'muted', text: 'Cobra en otra moneda: el recibo de nómina solo aplica a pagos en pesos.', missing: [] };
  }
  if (customer.payrollReady) {
    return { tone: 'ok', text: 'Tiene los datos para su recibo de nómina.', missing: [] };
  }
  const missing = Array.from(new Set((customer.payrollMissing ?? []).map((m) => String(m ?? '').trim()).filter(Boolean)));
  return {
    tone: 'warn',
    text: 'Le faltan datos para su recibo de nómina:',
    missing: missing.length > 0 ? missing : ['Faltan datos del distribuidor.'],
  };
}

// ── Comisiones ─────────────────────────────────────────────────────────────

const COMMISSION_BUCKETS: Record<string, { label: string; tone: StatementTone; hint: string }> = {
  estimate: {
    label: 'Estimado del periodo en curso',
    tone: 'outline',
    hint: 'El periodo sigue abierto: la cifra cambia con cada cálculo y no entra en los totales.',
  },
  pending: { label: 'Por pagar', tone: 'warning', hint: 'Periodo cerrado y sin pago registrado.' },
  paid: { label: 'Pagada', tone: 'success', hint: 'Con pago registrado.' },
  cancelled: { label: 'Cancelada', tone: 'destructive', hint: 'Cancelada: no se paga ni cuenta en los totales.' },
};

export interface CommissionBucketView {
  /** Nombre completo de la situación. */
  label: string;
  /** Lo que va DENTRO de la insignia (la tabla es ancha: el estimado se parte en dos renglones). */
  badge: string;
  /** Renglón chico bajo la insignia, o null. */
  sub: string | null;
  tone: StatementTone;
  hint: string;
}

export function commissionBucketView(row: Pick<StatementCommission, 'bucket' | 'status'>): CommissionBucketView {
  const known = COMMISSION_BUCKETS[row.bucket];
  if (!known) {
    const raw = String(row.bucket ?? '—');
    return { label: raw, badge: raw, sub: null, tone: 'secondary', hint: '' };
  }
  if (row.bucket === 'estimate') return { ...known, badge: 'Estimado', sub: 'del periodo en curso' };
  if (row.bucket === 'pending' && row.status === 'approved') {
    return { ...known, badge: known.label, sub: null, hint: 'Aprobada para pago y todavía sin pagar.' };
  }
  return { ...known, badge: known.label, sub: null };
}

/** Más recientes primero (número de periodo descendente). No modifica el arreglo recibido. */
export function sortCommissions(rows: readonly StatementCommission[] | null | undefined): StatementCommission[] {
  return [...(rows ?? [])].sort(
    (a, b) => num(b.periodNumber) - num(a.periodNumber) || String(a.commissionType).localeCompare(String(b.commissionType)),
  );
}

/** Periodos que se ven sin desplegar. */
export const VISIBLE_PERIODS = 12;

/** Las comisiones de los últimos `visiblePeriods` periodos a la vista y el resto tras «Ver todos los periodos». */
export function splitCommissions(
  rows: readonly StatementCommission[] | null | undefined,
  visiblePeriods = VISIBLE_PERIODS,
): { recent: StatementCommission[]; older: StatementCommission[] } {
  const sorted = sortCommissions(rows);
  const periods: number[] = [];
  for (const row of sorted) {
    if (!periods.includes(row.periodNumber)) periods.push(row.periodNumber);
  }
  const visible = new Set(periods.slice(0, Math.max(0, visiblePeriods)));
  return {
    recent: sorted.filter((r) => visible.has(r.periodNumber)),
    older: sorted.filter((r) => !visible.has(r.periodNumber)),
  };
}

/** Con qué importes se muestra una comisión: en la moneda de pago cuando el API la convirtió. */
export interface CommissionAmountsView {
  /** Moneda de subtotal y neto en pantalla. */
  currency: string;
  subtotal: number;
  net: number;
  /** El importe como lo guarda el sistema, cuando se muestra convertido (para decir de dónde sale). */
  stored: { currency: string; net: number; rate: number } | null;
  /** Está en otra moneda que la de pago y no hay tipo de cambio del periodo: se muestra tal como se guarda. */
  rateMissing: boolean;
}

/**
 * Tesorería ve y paga cada comisión en la moneda del distribuidor. Las comisiones de este sistema se guardan en
 * pesos: si el API manda su equivalente en la moneda de pago, ese es el importe de la fila (y debajo se dice de
 * cuántos pesos sale y con qué tipo de cambio). La conversión la hace el servidor; aquí solo se elige qué enseñar.
 */
export function commissionAmounts(
  row: Pick<StatementCommission, 'currencyCode' | 'subtotal' | 'net' | 'payEquivalent' | 'payRateMissing'>,
): CommissionAmountsView {
  const storedCurrency = upper(row.currencyCode) || 'MXN';
  const pay = row.payEquivalent;
  const payCurrency = upper(pay?.currencyCode);
  const usable =
    !!pay && !!payCurrency && payCurrency !== storedCurrency && Number.isFinite(Number(pay.net)) && Number.isFinite(Number(pay.subtotal));
  if (usable) {
    return {
      currency: payCurrency,
      subtotal: num(pay.subtotal),
      net: num(pay.net),
      stored: { currency: storedCurrency, net: num(row.net), rate: num(pay.rate) },
      rateMissing: false,
    };
  }
  return { currency: storedCurrency, subtotal: num(row.subtotal), net: num(row.net), stored: null, rateMissing: row.payRateMissing === true };
}

/** "18.83" o "18.8271": el tipo de cambio con dos a cuatro decimales. */
export function exchangeRateLabel(rate: number | null | undefined): string {
  const n = Number(rate);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export interface TaxPart {
  label: string;
  /** '+' suma al neto (IVA trasladado); '-' se le retiene. */
  sign: '+' | '-';
  amount: number;
}

/** De qué impuestos sale el neto (solo los que valen más de cero). */
export function taxParts(row: { iva?: number | null; ivaWithholding?: number | null; isr?: number | null; resico?: number | null }): TaxPart[] {
  const parts: TaxPart[] = [
    { label: 'IVA', sign: '+', amount: num(row.iva) },
    { label: 'Ret. IVA', sign: '-', amount: num(row.ivaWithholding) },
    { label: 'ISR', sign: '-', amount: num(row.isr) },
    { label: 'RESICO', sign: '-', amount: num(row.resico) },
  ];
  return parts.filter((p) => p.amount > 0);
}

export interface CommissionPaymentView {
  /**
   * `paid` = pagada; `deposit_only` = Tesorería registró el depósito para su recibo pero la
   * comisión aún no pasa a «Pagada»; `none` = sin pago.
   */
  kind: 'paid' | 'deposit_only' | 'none';
  date: string | null;
  reference: string | null;
  method: string | null;
  /** Lo depositado, solo cuando difiere del neto (p. ej. por una retención de convenio). */
  deposited: number | null;
  /** Retención por convenio con la empresa (0 si no hubo). */
  withheld: number;
  /** Importe en otra moneda cuando se dispersó así. */
  payout: { currencyCode: string; amount: number } | null;
}

export function commissionPaymentView(row: StatementCommission): CommissionPaymentView {
  const withheld = Math.max(0, num(row.companyWithheld));
  const payoutCurrency = upper(row.payoutCurrencyCode);
  const payout =
    payoutCurrency && payoutCurrency !== upper(row.currencyCode) && row.payoutAmount != null
      ? { currencyCode: payoutCurrency, amount: num(row.payoutAmount) }
      : null;
  if (row.bucket === 'paid') {
    const paidAmount = row.paidAmount == null ? null : num(row.paidAmount);
    return {
      kind: 'paid',
      date: row.paidAt ?? row.receiptPayment?.paidAt ?? null,
      reference: row.paidReference ?? row.receiptPayment?.reference ?? null,
      method: paymentMethodLabel(row.paymentMethod),
      // En otra moneda el importe depositado no es comparable con el neto: se enseña como «payout».
      deposited: paidAmount !== null && !payout && round2(paidAmount) !== round2(num(row.net)) ? paidAmount : null,
      withheld,
      payout,
    };
  }
  if (row.receiptPayment && row.bucket !== 'cancelled') {
    return {
      kind: 'deposit_only',
      date: row.receiptPayment.paidAt,
      reference: row.receiptPayment.reference,
      method: null,
      deposited: round2(num(row.receiptPayment.total)) !== round2(num(row.net)) ? num(row.receiptPayment.total) : null,
      withheld,
      payout: null,
    };
  }
  return { kind: 'none', date: null, reference: null, method: null, deposited: null, withheld: 0, payout: null };
}

/** Enlace a Tesorería › Comisiones en ese periodo, buscando al distribuidor. Solo comisiones de este sistema. */
export function commissionLink(row: Pick<StatementCommission, 'periodId' | 'source' | 'receiptPayment' | 'receipt'>, customerNumber: string): string | null {
  if (row.source !== 'v2' || !row.periodId) return null;
  const params = new URLSearchParams({ period: row.periodId });
  if (customerNumber) params.set('search', customerNumber);
  if (row.receiptPayment || row.receipt) params.set('vista', 'recibos');
  return `/admin/comisiones?${params.toString()}`;
}

// ── Comprobantes ───────────────────────────────────────────────────────────

export type ReceiptStatusBucket = 'stamped' | 'in_progress' | 'rejected' | 'cancel_pending' | 'cancelled' | 'other';

/** El API manda el estatus de facturación tal cual: se agrupa en lo que le importa a Tesorería. */
export function receiptStatusBucket(status: string | null | undefined): ReceiptStatusBucket {
  const s = (status ?? '').trim().toLowerCase();
  if (s === 'stamped' || s === 'sent' || s === 'registered' || s === 'active') return 'stamped';
  if (s === 'pending' || s === 'stamping' || s === 'in_progress') return 'in_progress';
  if (s === 'error' || s === 'rejected') return 'rejected';
  if (s === 'cancel_pending') return 'cancel_pending';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  return 'other';
}

export type ReceiptTone = 'green' | 'blue' | 'red' | 'amber' | 'gray' | 'none';

export interface ReceiptView {
  tone: ReceiptTone;
  text: string;
  /** Explicación al pasar el cursor. */
  title?: string;
  /** Motivo del rechazo: se enseña a la vista, no solo al pasar el cursor. */
  detail?: string | null;
}

/** Cómo se enseña un comprobante que SÍ existe. */
export function receiptView(receipt: StatementReceipt): ReceiptView {
  const bucket = receiptStatusBucket(receipt.status);
  const short = shortUuid(receipt.uuid);
  const withFolio = (text: string) => (short ? `${text} · ${short}` : text);
  if (receipt.kind === 'received_cfdi') {
    if (bucket === 'cancelled') return { tone: 'gray', text: 'CFDI cancelado', title: receipt.uuid ?? undefined };
    if (bucket === 'rejected') return { tone: 'red', text: 'CFDI con problema', detail: receipt.error ?? null };
    return {
      tone: 'green',
      text: withFolio('CFDI del distribuidor'),
      title: receipt.uuid ? `Factura que emitió el distribuidor · ${receipt.uuid}` : 'Factura que emitió el distribuidor',
    };
  }
  switch (bucket) {
    case 'stamped':
      return { tone: 'green', text: withFolio('Timbrado'), title: receipt.uuid ? `Recibo de nómina · ${receipt.uuid}` : 'Recibo de nómina timbrado' };
    case 'in_progress':
      return { tone: 'blue', text: 'En proceso', title: 'El recibo se está timbrando; actualiza en unos segundos.' };
    case 'rejected':
      return { tone: 'red', text: 'Rechazado', title: receipt.error ?? 'El SAT o el PAC rechazó el recibo.', detail: receipt.error ?? null };
    case 'cancel_pending':
      return { tone: 'gray', text: 'Cancelación en trámite', title: receipt.uuid ?? undefined };
    case 'cancelled':
      return { tone: 'gray', text: 'Recibo cancelado', title: receipt.uuid ?? undefined };
    default:
      return { tone: 'gray', text: receipt.status ? String(receipt.status) : 'Sin estatus', title: receipt.uuid ?? undefined };
  }
}

/**
 * Qué decir cuando NO hay comprobante. Solo los ASIMILADOS en pesos llevan recibo de nómina;
 * los demás regímenes emiten su factura (que el sistema solo registra para los bonos de
 * inscripción) o no llevan comprobante.
 */
export function noReceiptView(input: {
  /** Tiene pago (o depósito) registrado. */
  paid: boolean;
  regime: string | null | undefined;
  currencyCode: string | null | undefined;
  /** Pagada en el sistema anterior: su comprobante no vive aquí. */
  legacy?: boolean;
  /** El sistema registra el CFDI que emite el distribuidor (hoy solo en bonos de inscripción). */
  tracksReceivedCfdi?: boolean;
}): ReceiptView {
  if (!input.paid) return { tone: 'none', text: '—', title: 'El comprobante va después del pago.' };
  if (input.legacy) return { tone: 'none', text: '—', title: 'Pagada en el sistema anterior: su comprobante no está en este sistema.' };
  const regime = upper(input.regime);
  if (!regime) return { tone: 'none', text: '—' };
  if (regime === 'SIN_IMPUESTO') return { tone: 'none', text: 'Sin comprobante', title: 'No lleva comprobante fiscal.' };
  if (regime === 'ASIMILADOS') {
    if (upper(input.currencyCode) && upper(input.currencyCode) !== 'MXN') {
      return { tone: 'none', text: 'Solo en pesos', title: 'El recibo de nómina solo aplica a pagos en pesos.' };
    }
    return { tone: 'amber', text: 'Sin recibo', title: 'Pagado y todavía sin recibo de nómina timbrado.' };
  }
  if (input.tracksReceivedCfdi) {
    return { tone: 'amber', text: 'Sin CFDI', title: 'El distribuidor debe emitir su CFDI a Tonic Life por este pago.' };
  }
  return { tone: 'none', text: 'Emite su factura', title: `Cobra como ${regimeLabel(regime)}: el distribuidor emite su factura.` };
}

export function commissionReceiptView(row: StatementCommission): ReceiptView {
  if (row.receipt) return receiptView(row.receipt);
  if (row.bucket === 'cancelled') return { tone: 'none', text: '—' };
  return noReceiptView({
    paid: row.bucket === 'paid' || !!row.receiptPayment,
    regime: row.taxRegime,
    currencyCode: row.currencyCode,
    legacy: row.source === 'legacy',
  });
}

export function kitBonusReceiptView(group: StatementKitBonusGroup): ReceiptView {
  if (group.receipt) return receiptView(group.receipt);
  return noReceiptView({
    paid: group.status === 'paid',
    regime: group.regime,
    currencyCode: group.currencyCode,
    tracksReceivedCfdi: true,
  });
}

export function cedeaReceiptView(row: StatementCedeaBonus): ReceiptView {
  if (row.receipt) return receiptView(row.receipt);
  // El bono CEDEA solo se registra cuando ya se depositó; su recibo es de nómina en pesos.
  if (upper(row.currencyCode) && upper(row.currencyCode) !== 'MXN') {
    return { tone: 'none', text: 'Solo en pesos', title: 'El recibo de nómina solo aplica a pagos en pesos.' };
  }
  return { tone: 'amber', text: 'Sin recibo', title: 'Pagado y todavía sin recibo de nómina timbrado.' };
}

// ── Bonos de inscripción ───────────────────────────────────────────────────

const KIT_BONUS_STATUSES: Record<string, { label: string; tone: StatementTone; hint: string }> = {
  pending: { label: 'Por pagar', tone: 'warning', hint: 'Sin pago registrado.' },
  held: { label: 'Apartado', tone: 'info', hint: 'Apartado: no se paga hasta resolver lo que falta.' },
  paid: { label: 'Pagado', tone: 'success', hint: 'Con pago registrado.' },
  // «outline» y no «secondary»: en este tema «secondary» e «info» son el mismo azul que «Apartado».
  excluded: { label: 'No pagado', tone: 'outline', hint: 'Tesorería lo marcó como «no pagado»: no se deposita.' },
};

export function kitBonusStatusView(group: Pick<StatementKitBonusGroup, 'status' | 'holdReason' | 'holdMessage'>): {
  label: string;
  tone: StatementTone;
  hint: string;
} {
  const known = KIT_BONUS_STATUSES[group.status];
  if (!known) return { label: String(group.status ?? '—'), tone: 'secondary', hint: '' };
  if (group.status === 'held' && upper(group.holdReason) === 'REGIME_MISSING') {
    return { ...known, hint: 'Apartado: el patrocinador no tiene régimen fiscal asignado. No se paga hasta que lo tenga.' };
  }
  // Otro motivo: se muestra el que explica el servidor.
  const message = (group.holdMessage ?? '').trim();
  if (group.status === 'held' && message) return { ...known, hint: message };
  return known;
}

/**
 * Aviso de los kits que hoy no generan bono (el API solo manda cuántos son): no aparecen en la tabla porque su
 * importe es cero mientras el kit no tenga regla de bono para su país o falte el tipo de cambio.
 */
export function kitBonusesWithoutAmountNote(count: number | null | undefined): string | null {
  const n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n === 1
    ? 'Además, 1 kit de sus inscritos no genera bono por ahora: el kit no tiene regla de bono para su país o falta el tipo de cambio.'
    : `Además, ${n} kits de sus inscritos no generan bono por ahora: el kit no tiene regla de bono para su país o falta el tipo de cambio.`;
}

const ymd = (value: string | null | undefined): string | null => {
  const s = (value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

/** Primera y última fecha de compra de los kits del grupo (YYYY-MM-DD), o null si no hay. */
export function purchaseRange(items: readonly Pick<StatementKitBonusItem, 'purchaseDate'>[] | null | undefined): { from: string; to: string } | null {
  const dates = (items ?? [])
    .map((i) => ymd(i.purchaseDate))
    .filter((d): d is string => d !== null)
    .sort();
  if (dates.length === 0) return null;
  return { from: dates[0], to: dates[dates.length - 1] };
}

/**
 * Cómo se titula el grupo: por su semana (lunes a domingo) cuando la trae; si ya se pagó
 * y viene agrupado por depósito, por la fecha de pago; si no, por las fechas de compra.
 */
export type KitBonusGroupTitle =
  | { kind: 'week'; from: string; to: string }
  | { kind: 'paid'; date: string; purchases: { from: string; to: string } | null }
  | { kind: 'purchases'; from: string; to: string }
  | { kind: 'unknown' };

export function kitBonusGroupTitle(group: Pick<StatementKitBonusGroup, 'weekStart' | 'weekEnd' | 'paidAt' | 'items'>): KitBonusGroupTitle {
  const from = ymd(group.weekStart);
  const to = ymd(group.weekEnd);
  if (from && to) return { kind: 'week', from, to };
  const purchases = purchaseRange(group.items);
  const paid = ymd(group.paidAt);
  if (paid) return { kind: 'paid', date: paid, purchases };
  if (purchases) return { kind: 'purchases', ...purchases };
  return { kind: 'unknown' };
}

/** Fecha con la que se ordena un grupo: su semana, su pago o su primera compra. */
function kitBonusSortDate(group: StatementKitBonusGroup): string {
  return ymd(group.weekStart) ?? ymd(group.paidAt) ?? purchaseRange(group.items)?.from ?? '';
}

const KIT_STATUS_ORDER: Record<string, number> = { pending: 0, held: 1, paid: 2, excluded: 3 };

/** Más recientes primero; a igual fecha, lo que falta por pagar antes que lo pagado. */
export function sortKitBonuses(groups: readonly StatementKitBonusGroup[] | null | undefined): StatementKitBonusGroup[] {
  return [...(groups ?? [])].sort((a, b) => {
    const byDate = kitBonusSortDate(b).localeCompare(kitBonusSortDate(a));
    if (byDate !== 0) return byDate;
    return (KIT_STATUS_ORDER[a.status] ?? 9) - (KIT_STATUS_ORDER[b.status] ?? 9) || String(a.key).localeCompare(String(b.key));
  });
}

/** Tope de días del rango de Tesorería › Bono de inscripción. */
const BONUS_SCREEN_MAX_DAYS = 366;

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/**
 * Enlace a Tesorería › Bono de inscripción con el rango del grupo y el número del patrocinador
 * (todas las sucursales, porque el estado de cuenta junta CEDIS y CEDEAS). Null si el grupo no
 * trae fechas con las que acotar la pantalla.
 */
export function kitBonusLink(group: Pick<StatementKitBonusGroup, 'weekStart' | 'weekEnd' | 'items'>, customerNumber: string): string | null {
  const week = ymd(group.weekStart) && ymd(group.weekEnd) ? { from: ymd(group.weekStart)!, to: ymd(group.weekEnd)! } : null;
  const range = week ?? purchaseRange(group.items);
  if (!range || range.from > range.to || daysBetween(range.from, range.to) > BONUS_SCREEN_MAX_DAYS) return null;
  const params = new URLSearchParams({ de: range.from, hasta: range.to });
  if (customerNumber) params.set('q', customerNumber);
  params.set('sucursal', 'all');
  return `/admin/tesoreria/bonos?${params.toString()}`;
}

// ── Errores ────────────────────────────────────────────────────────────────

/** Texto del error al cargar, según lo que contestó el servidor. */
export function statementErrorText(status: number | null | undefined, serverMessage: string): string {
  if (status === 403) return 'Tu usuario no tiene permiso para ver el estado de cuenta (lo ve Tesorería).';
  if (status === 404) return 'El estado de cuenta todavía no está disponible en el servidor, o el distribuidor no existe.';
  return serverMessage || 'No se pudo cargar el estado de cuenta.';
}
