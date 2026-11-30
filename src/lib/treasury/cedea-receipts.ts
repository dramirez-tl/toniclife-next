// cedea-receipts.ts - Reglas puras (sin red ni React) del pago y el recibo de
// nómina del bono CEDEA en Tesorería › CEDEAS (30-nov-2026).
//
// El bono de cada CEDEA lo calcula el sistema; Tesorería lo deposita con su
// archivo. A los dueños con contrato ASIMILADOS (en pesos) se les timbra un
// recibo de nómina: primero se registra lo que se DEPOSITÓ (que puede no ser lo
// que el sistema calcula hoy) y después se timbra.

import type {
  CedeaBranchEarnings,
  CedeaReceiptRow,
  CedeaReceiptStampResult,
} from '@/types/cedea';

/** Régimen del contrato que cobra con recibo de nómina. */
export const CEDEA_RECEIPT_REGIME = 'ASIMILADOS';

/** ¿A esta CEDEA se le timbra recibo de nómina? Contrato ASIMILADOS en pesos. */
export function cedeaReceiptApplies(b: Pick<CedeaBranchEarnings, 'contract' | 'currencyCode'>): boolean {
  return (
    (b.contract?.taxRegimeCode ?? '').trim().toUpperCase() === CEDEA_RECEIPT_REGIME &&
    (b.currencyCode ?? '').trim().toUpperCase() === 'MXN'
  );
}

/** Por qué una CEDEA no lleva recibo de nómina (para la celda); null si sí lleva. */
export function cedeaNoReceiptReason(b: Pick<CedeaBranchEarnings, 'contract' | 'currencyCode'>): string | null {
  if (cedeaReceiptApplies(b)) return null;
  if (!b.contract) return 'Captura primero el contrato (dueño y régimen).';
  const regime = (b.contract.taxRegimeCode ?? '').trim().toUpperCase();
  if (!regime) return 'El contrato no tiene régimen fiscal.';
  if (regime === CEDEA_RECEIPT_REGIME) return 'El recibo de nómina solo aplica a bonos en pesos.';
  if (regime === 'SIN_IMPUESTO') return 'No lleva comprobante fiscal.';
  return `Cobra como ${regime}: el dueño emite su factura.`;
}

/** Situación del pago y su recibo. */
export type CedeaReceiptBucket =
  /** Sin pago registrado. */
  | 'unpaid'
  /** Recibo timbrado. */
  | 'stamped'
  /** El timbrado está en curso. */
  | 'in_progress'
  /** El SAT o el PAC rechazó el último intento. */
  | 'rejected'
  /** Pagado, pero al dueño le faltan datos para timbrar. */
  | 'missing_data'
  /** Pagado y con datos completos: listo para timbrar. */
  | 'ready';

export function cedeaReceiptBucket(row: CedeaReceiptRow | null | undefined): CedeaReceiptBucket {
  if (!row) return 'unpaid';
  const v = row.voucher;
  if (v.status === 'stamped') return 'stamped';
  if (v.status === 'in_progress') return 'in_progress';
  if (v.status === 'error') return 'rejected';
  if (v.issues.length > 0) return 'missing_data';
  return 'ready';
}

/** ¿Se puede mandar a timbrar ahora? Pagado, sin recibo vivo y con los datos completos. */
export function canStampCedeaReceipt(row: CedeaReceiptRow | null | undefined): boolean {
  if (!row) return false;
  const bucket = cedeaReceiptBucket(row);
  return (bucket === 'ready' || bucket === 'rejected') && row.voucher.issues.length === 0;
}

/** ¿Se puede revertir el registro del pago? Solo sin recibo timbrado ni en curso. */
export function canRevertCedeaPayment(row: CedeaReceiptRow | null | undefined): boolean {
  const bucket = cedeaReceiptBucket(row);
  return bucket === 'ready' || bucket === 'rejected' || bucket === 'missing_data';
}

/** "Timbrar" la primera vez; "Reintentar" después de un rechazo. */
export const cedeaStampLabel = (row: CedeaReceiptRow | null | undefined): string =>
  cedeaReceiptBucket(row) === 'rejected' ? 'Reintentar' : 'Timbrar';

/** Pagos del periodo por sucursal. */
export function cedeaReceiptsByBranch(rows: readonly CedeaReceiptRow[] | null | undefined): Map<string, CedeaReceiptRow> {
  return new Map((rows ?? []).map((r) => [r.branchId, r]));
}

// ---------------- Captura del pago ----------------

/**
 * Importe tecleado → número con centavos, o null si no es un importe válido.
 * Acepta "$262,868.66", "262868.66" y "2 177.54"; rechaza negativos, texto y
 * más de dos decimales.
 */
export function parseCedeaAmount(text: string | null | undefined): number | null {
  const clean = (text ?? '').replace(/[$\s,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export interface CedeaPaymentDraft {
  amount: string;
  /** YYYY-MM-DD */
  paidAt: string;
  reference: string;
}

export interface CedeaPaymentDraftErrors {
  amount?: string;
  paidAt?: string;
}

/**
 * Lo que impide pedir la vista previa. La regla completa (tope del importe,
 * contrato, periodo) la aplica el servidor; aquí solo lo evidente.
 */
export function cedeaPaymentDraftErrors(
  draft: CedeaPaymentDraft,
  ctx: { today: string; periodEndDate: string; periodName: string },
): CedeaPaymentDraftErrors {
  const errors: CedeaPaymentDraftErrors = {};
  if (!draft.amount.trim()) errors.amount = 'Captura el bono que se depositó.';
  else if (parseCedeaAmount(draft.amount) === null) errors.amount = 'Importe no válido: usa solo números y hasta dos decimales.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.paidAt)) errors.paidAt = 'Indica la fecha del depósito.';
  else if (draft.paidAt > ctx.today) errors.paidAt = 'La fecha de pago no puede ser posterior a hoy.';
  else if (draft.paidAt <= ctx.periodEndDate) errors.paidAt = `Debe ser posterior al cierre de ${ctx.periodName}.`;
  return errors;
}

/** Clave de una vista previa: si el borrador cambia, la vista previa ya no vale. */
export function cedeaDraftKey(draft: CedeaPaymentDraft): string {
  return `${parseCedeaAmount(draft.amount) ?? ''}|${draft.paidAt}`;
}

// ---------------- Mensajes ----------------

/** Qué decirle a quien timbró, según lo que contestó el servidor. */
export function cedeaStampResultMessage(
  result: CedeaReceiptStampResult,
  branchCode: string,
): { tone: 'success' | 'error' | 'info'; text: string } {
  const what = `bono CEDEA ${branchCode}`;
  if (result.status === 'stamped' || result.status === 'sent') {
    return { tone: 'success', text: `Recibo de nómina ${result.folio ?? ''} timbrado: ${what}.`.replace(/\s+/g, ' ') };
  }
  if (result.status === 'error') {
    return { tone: 'error', text: `El SAT rechazó el recibo del ${what}: ${result.error ?? 'sin detalle'}` };
  }
  return { tone: 'info', text: `Recibo del ${what} en proceso; actualiza en unos segundos.` };
}
