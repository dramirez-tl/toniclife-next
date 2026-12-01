// payment-changes.ts - Reglas puras (sin red ni React) de la corrección del
// método de pago de una venta: quién ve el lápiz, cuándo el motivo alcanza y
// los textos del resultado. El API vuelve a validar todo.

import { PAYMENT_METHOD_OPTIONS } from '@/components/admin/pos/payment-method-options';
import type {
  PaymentBulkResult,
  PaymentChange,
  PaymentChangePreview,
  PaymentFiscalAction,
  PaymentPart,
  PaymentPartLabelled,
} from '@/types/payment-changes';

export const PAYMENT_METHOD_PERMISSION = 'pos:payment_method';
export const PAYMENT_REASON_MIN = 10;
export const PAYMENT_REASON_MAX = 500;

/** Roles que ya corregían el método antes del permiso (espejo del API). */
const LEGACY_ROLES = ['super_admin', 'admin', 'administrador', 'contabilidad', 'accountant', 'finance'];

/** ¿Se le muestra el lápiz? Por el permiso (Operaciones, Contabilidad) o por los roles de siempre. */
export function canCorrectPaymentMethod(
  roles: readonly string[] | null | undefined,
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    (roles ?? []).some((r) => LEGACY_ROLES.includes(r)) || (permissions ?? []).includes(PAYMENT_METHOD_PERMISSION)
  );
}

/** Cabecera de una venta con varios cobros: se pide mandando el reparto (forma de pago + importe). */
export const MIXED_METHOD = 'mixed';
/** Formas de pago distintas que puede llevar una venta (espejo del API). */
export const PAYMENT_SPLIT_MAX_PARTS = 6;

/** Métodos para TODA la venta (un solo cobro). "Mixto" va aparte: abre el reparto. */
export const PAYMENT_EDIT_OPTIONS = PAYMENT_METHOD_OPTIONS.filter((o) => o.value !== MIXED_METHOD);
/** Formas de pago de UN cobro del reparto: "Mixto" no es una forma de pago. */
export const PAYMENT_PART_OPTIONS = PAYMENT_EDIT_OPTIONS;

const PART_LABEL: Record<string, string> = {
  ...Object.fromEntries(PAYMENT_METHOD_OPTIONS.map((o) => [o.value, o.label])),
  deposit: 'Depósito',
};
/** Etiqueta de una forma de pago. */
export const paymentPartLabel = (method: string): string => PART_LABEL[method] ?? method;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** $1,024.50 */
export const moneyMx = (n: number): string =>
  `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ================================
// "MIXTO": REPARTIR EL COBRO (Diego, 30-nov-2026)
// ================================

/**
 * "1,024.50", "$1024.5" o "1024" → 1024.5 / 1024. null si no es un importe mayor a cero con dos decimales
 * como máximo. La coma solo se acepta como separador de miles ("1024,50" no es un importe válido aquí).
 */
export function parsePartAmount(text: string): number | null {
  const clean = text.replace(/[$\s]/g, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? round2(n) : null;
}

/** Un renglón del reparto mientras se captura (el importe es lo que hay escrito). */
export interface SplitDraftRow {
  method: string;
  amount: string;
}

export interface SplitDraftState {
  /** Los cobros ya válidos, en el orden capturado. */
  parts: PaymentPart[];
  /** Suma de los importes válidos. */
  captured: number;
  /** Lo que falta para llegar a lo cobrado (negativo = sobra). */
  missing: number;
  /** Lo primero que hay que corregir en la captura; null si no hay nada mal escrito. */
  error: string | null;
  /** Bien capturado y suma exactamente lo cobrado. */
  complete: boolean;
}

/** Cómo va la captura del reparto. Un renglón totalmente vacío no cuenta. */
export function splitDraftState(rows: readonly SplitDraftRow[], paidTotal: number): SplitDraftState {
  const parts: PaymentPart[] = [];
  let error: string | null = null;
  for (const row of rows) {
    const typed = row.amount.trim();
    if (!row.method && !typed) continue;
    if (!row.method) {
      error ??= 'Elige la forma de pago de cada importe.';
      continue;
    }
    const label = paymentPartLabel(row.method);
    if (parts.some((p) => p.method === row.method)) {
      error ??= `${label} está repetida: cada forma de pago va una sola vez, con la suma de sus importes.`;
      continue;
    }
    const amount = parsePartAmount(typed);
    if (amount === null) {
      error ??= typed ? `El importe de ${label} no es válido.` : `Escribe el importe de ${label}.`;
      continue;
    }
    parts.push({ method: row.method, amount });
  }
  const captured = round2(parts.reduce((a, p) => a + p.amount, 0));
  const missing = round2(paidTotal - captured);
  if (!error && parts.length === 0) error = 'Captura las formas de pago y sus importes.';
  return { parts, captured, missing, error, complete: !error && parts.length > 0 && missing === 0 && paidTotal > 0 };
}

/**
 * Con qué empieza el reparto: si la venta ya era mixta, sus cobros (los de la misma forma, sumados); si no, su
 * método con todo lo cobrado y un renglón en blanco para la otra forma de pago.
 */
export function initialSplitRows(
  preview: Pick<PaymentChangePreview, 'currentPayments' | 'currentMethod' | 'paidTotal'>,
): SplitDraftRow[] {
  const byMethod = new Map<string, number>();
  for (const p of preview.currentPayments ?? []) {
    byMethod.set(p.method, round2((byMethod.get(p.method) ?? 0) + p.amount));
  }
  if (byMethod.size > 1) {
    return [...byMethod.entries()].map(([method, amount]) => ({ method, amount: amount.toFixed(2) }));
  }
  const [only] = [...byMethod.entries()];
  const method = only?.[0] ?? preview.currentMethod ?? '';
  const total = preview.paidTotal ?? only?.[1] ?? 0;
  return [
    { method: method === MIXED_METHOD ? '' : method, amount: total > 0 ? total.toFixed(2) : '' },
    { method: '', amount: '' },
  ];
}

/** ¿El reparto es el que la venta ya tiene? (mismas formas de pago con los mismos importes, en cualquier orden) */
export function sameComposition(parts: readonly PaymentPart[], current: readonly PaymentPart[]): boolean {
  const sum = (list: readonly PaymentPart[]) => {
    const out = new Map<string, number>();
    for (const p of list) if (p.amount > 0) out.set(p.method, round2((out.get(p.method) ?? 0) + p.amount));
    return out;
  };
  const a = sum(parts);
  const b = sum(current);
  return a.size === b.size && [...a.entries()].every(([method, amount]) => b.get(method) === amount);
}

/**
 * Pone lo que falta en el último renglón que todavía no tiene importe. null si no falta nada o no hay renglón
 * sin importe.
 */
export function fillMissing(rows: readonly SplitDraftRow[], paidTotal: number): SplitDraftRow[] | null {
  const captured = round2(rows.reduce((a, r) => a + (parsePartAmount(r.amount) ?? 0), 0));
  const missing = round2(paidTotal - captured);
  const index = rows.map((r) => r.amount.trim()).lastIndexOf('');
  if (missing <= 0 || index < 0) return null;
  return rows.map((r, i) => (i === index ? { ...r, amount: missing.toFixed(2) } : r));
}

/** El reparto como viaja en la revisión previa: "card:600.00,cash:424.50". */
export const encodePaymentParts = (parts: readonly PaymentPart[]): string =>
  parts.map((p) => `${p.method}:${p.amount.toFixed(2)}`).join(',');

/** "Tarjeta $600.00 + Efectivo $424.50". */
export function describeParts(
  parts: readonly (PaymentPart | PaymentPartLabelled)[],
  labelOf: (method: string) => string = paymentPartLabel,
): string {
  return parts
    .map((p) => `${'label' in p && p.label ? p.label : labelOf(p.method)} ${moneyMx(p.amount)}`)
    .join(' + ');
}

/** El cambio en una línea: con varios cobros dice el reparto completo, antes y después. */
export function paymentChangeSummary(
  change: Pick<PaymentChange, 'previousLabel' | 'newLabel' | 'previousPayments' | 'newPayments'>,
): string {
  const before = change.previousPayments ?? [];
  const after = change.newPayments ?? [];
  if (before.length > 1 || after.length > 1) {
    return `${before.length > 0 ? describeParts(before) : change.previousLabel} → ${after.length > 0 ? describeParts(after) : change.newLabel}`;
  }
  return `${change.previousLabel} → ${change.newLabel}`;
}

/** Motivo sin espacios de sobra. */
export const cleanReason = (reason: string): string => reason.replace(/\s+/g, ' ').trim();

export const reasonIsEnough = (reason: string, min = PAYMENT_REASON_MIN): boolean => cleanReason(reason).length >= min;

/** Cuántos caracteres faltan para que el motivo alcance (0 = ya alcanza). */
export const reasonMissing = (reason: string, min = PAYMENT_REASON_MIN): number =>
  Math.max(0, min - cleanReason(reason).length);

/** ¿Se puede guardar? Hay revisión, el cambio se permite y el motivo alcanza. */
export function canSavePaymentChange(preview: PaymentChangePreview | null | undefined, reason: string): boolean {
  return !!preview && preview.allowed && reasonIsEnough(reason, preview.reasonMinLength);
}

/** Qué le queda por hacer a Contabilidad, en corto (para el aviso al guardar). */
export function fiscalFollowUp(action: PaymentFiscalAction, folio: string | null): string {
  if (action === 'reissue_global') {
    return `La factura global${folio ? ` ${folio}` : ''} quedó por reexpedir: avisa a Contabilidad.`;
  }
  if (action === 'replace_nominative') {
    return `La factura${folio ? ` ${folio}` : ''} del cliente quedó por sustituir: avisa a Contabilidad.`;
  }
  return '';
}

/** Resultado de una corrección en bloque, en una frase. */
export function bulkSummary(result: PaymentBulkResult, targetLabel: string): string {
  const moved =
    result.changed === 1 ? `1 ticket pasó a ${targetLabel}` : `${result.changed} tickets pasaron a ${targetLabel}`;
  const pending =
    result.pendingInvoices > 0
      ? `; ${result.pendingInvoices} ${result.pendingInvoices === 1 ? 'dejó' : 'dejaron'} una factura por corregir`
      : '';
  return `${moved}${pending}`;
}

/** Los que no se pudieron, con su motivo (folio: motivo). */
export function bulkFailures(result: PaymentBulkResult, folioOf: (saleId: string) => string): string[] {
  return result.results
    .filter((r) => !r.ok)
    .map((r) => `${r.saleNumber ?? folioOf(r.saleId)}: ${r.message ?? 'no se pudo mover'}`);
}

/** Color del estado de la factura en el historial. */
export const FISCAL_STATE_CLASS: Record<string, string> = {
  not_needed: 'border-gray-200 bg-gray-50 text-gray-600',
  pending_reissue: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_declare: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_replace: 'border-amber-200 bg-amber-50 text-amber-800',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};
