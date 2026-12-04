// commission-payments.ts - Reglas puras (sin red ni React) para REGISTRAR los
// depósitos de comisiones en Tesorería › Comisiones › Pagos y recibos de nómina:
// uno por uno («Registrar pago») y en masa («Subir Excel de pagos»).
//
// Contexto (3-dic-2026, Sistemas): "el proceso de pagos de comisiones, tanto de
// forma individual uno por uno como de forma masiva". Tesorería deposita con su
// banco; aquí se anota CUÁNDO se depositó cada comisión. Los importes no se
// capturan: el servidor guarda los que calculó el sistema, y si el Excel trae
// otros, ese renglón no se registra. Sin pago registrado no hay recibo que timbrar.

import { receiptBucket } from '@/lib/treasury/commission-receipts';
import type {
  CommissionPaymentItemStatus,
  CommissionPaymentResultRow,
  CommissionPaymentsImportFile,
  CommissionPaymentsResult,
  CommissionReceiptPeriod,
  CommissionReceiptRow,
} from '@/types/commission-receipts';

type Tone = 'success' | 'warning' | 'error' | 'info';

const dmy = (iso: string): string => iso.slice(0, 10).split('-').reverse().join('/');

// ---------------- Qué se puede hacer con un renglón ----------------

/** Registrar su pago: aún no tiene uno y el periodo ya cerró (antes, la comisión todavía puede cambiar). */
export function canRegisterPayment(row: CommissionReceiptRow, period: Pick<CommissionReceiptPeriod, 'isClosed'> | undefined): boolean {
  return period?.isClosed === true && receiptBucket(row) === 'unpaid';
}

/**
 * Quitar un pago registrado por error: solo mientras no tenga recibo vigente ni
 * en proceso y no haya pasado a «Pagada» (el servidor lo vuelve a comprobar).
 */
/** Nombre del Excel de folios: "Recibos_comisiones_NOVIEMBRE_2026.xlsx" (el mismo que propone el servidor). */
export function receiptsExportFilename(periodName: string | null | undefined): string {
  const safe = (periodName ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `Recibos_comisiones_${safe || 'periodo'}.xlsx`;
}

export function canRevertPayment(row: CommissionReceiptRow): boolean {
  if (!row.payment) return false;
  const bucket = receiptBucket(row);
  if (bucket !== 'ready' && bucket !== 'missing_data' && bucket !== 'rejected') return false;
  return row.commissionStatus !== 'paid' && row.commissionStatus !== 'reconciled';
}

// ---------------- La fecha del depósito ----------------

/** El primer día en que pudo depositarse: el siguiente al cierre del periodo. */
export function minPaidAt(periodEndDate: string | undefined): string | undefined {
  if (!periodEndDate || !/^\d{4}-\d{2}-\d{2}/.test(periodEndDate)) return undefined;
  const d = new Date(`${periodEndDate.slice(0, 10)}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Por qué no sirve la fecha del depósito (null = sirve). `required` = no puede ir vacía. */
export function paidAtProblem(
  paidAt: string,
  ctx: { periodEndDate?: string; periodName: string; today: string; required?: boolean },
): string | null {
  const value = paidAt.trim();
  if (!value) return ctx.required === false ? null : 'Captura la fecha en que se hizo el depósito.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'La fecha no es válida.';
  if (value > ctx.today) return 'La fecha del depósito no puede ser posterior a hoy.';
  if (ctx.periodEndDate && value <= ctx.periodEndDate.slice(0, 10)) {
    return `Debe ser posterior al cierre de ${ctx.periodName} (${dmy(ctx.periodEndDate)}).`;
  }
  return null;
}

/** Motivo para quitar un pago: entre 3 y 300 caracteres. */
export const revertReasonOk = (reason: string): boolean => {
  const n = reason.trim().length;
  return n >= 3 && n <= 300;
};

// ---------------- Resultado de registrar ----------------

export const PAYMENT_STATUS_LABEL: Record<CommissionPaymentItemStatus, string> = {
  ok: 'Se registra',
  not_found: 'Sin comisión en el periodo',
  duplicate: 'Repetido en el archivo',
  already_registered: 'Ya estaba registrado',
  cancelled: 'Comisión cancelada',
  not_asimilados: 'No es de asimilados',
  not_mxn: 'No es en pesos',
  no_amount: 'Comisión en $0',
  amount_mismatch: 'El importe no coincide',
  bad_date: 'Falta la fecha o no es válida',
};

/** Aviso tras registrar UN pago. */
export function registerNotice(who: string, result: CommissionPaymentsResult): { tone: Tone; text: string } {
  const row = result.rows[0];
  if (result.applied && row?.status === 'ok' && row.paymentId) {
    return { tone: 'success', text: `Pago registrado para ${who}. Ya puedes timbrar su recibo.` };
  }
  if (row?.status === 'already_registered') {
    return { tone: 'info', text: `El pago de ${who} ya estaba registrado.` };
  }
  return { tone: 'error', text: `No se registró el pago de ${who}: ${row?.message ?? 'el servidor no dio el motivo.'}` };
}

export interface RejectedGroup {
  status: CommissionPaymentItemStatus;
  label: string;
  rows: CommissionPaymentResultRow[];
}

/** Los renglones que NO se registran, agrupados por motivo (el más numeroso primero). */
export function rejectedGroups(rows: readonly CommissionPaymentResultRow[]): RejectedGroup[] {
  const groups = new Map<CommissionPaymentItemStatus, CommissionPaymentResultRow[]>();
  for (const row of rows) {
    if (row.status === 'ok') continue;
    const list = groups.get(row.status);
    if (list) list.push(row);
    else groups.set(row.status, [row]);
  }
  return [...groups.entries()]
    .map(([status, list]) => ({ status, label: PAYMENT_STATUS_LABEL[status] ?? status, rows: list }))
    .sort((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label));
}

const pagos = (n: number) => `${n.toLocaleString('es-MX')} ${n === 1 ? 'pago' : 'pagos'}`;

/** Aviso tras APLICAR la carga masiva. */
export function importNotice(result: CommissionPaymentsResult): { tone: Tone; text: string } {
  const done = result.summary.registered;
  const skipped = result.rows.length - done;
  if (done === 0) return { tone: 'error', text: 'No se registró ningún pago. Revisa los motivos en la vista previa.' };
  const head = `${pagos(done)} ${done === 1 ? 'registrado' : 'registrados'}`;
  const next = 'Siguiente paso: «Timbrar las listas».';
  if (skipped === 0) return { tone: 'success', text: `${head}. ${next}` };
  return { tone: 'warning', text: `${head}; ${skipped.toLocaleString('es-MX')} ${skipped === 1 ? 'renglón no se registró' : 'renglones no se registraron'}. ${next}` };
}

// ---------------- El archivo ----------------

/** El servidor acepta hasta 5 MB. */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** Por qué no sirve el archivo elegido (null = sirve). */
export function importFileProblem(file: { name: string; size: number } | null): string | null {
  if (!file) return 'Elige el archivo de Excel con el que se depositó.';
  if (!/\.xlsx$/i.test(file.name)) return 'Debe ser un Excel .xlsx (si es .xls o .csv, ábrelo y guárdalo como .xlsx).';
  if (file.size > IMPORT_MAX_BYTES) return 'El archivo pesa más de 5 MB: deja solo la hoja de las comisiones y vuelve a guardarlo.';
  if (file.size === 0) return 'El archivo está vacío.';
  return null;
}

/** Qué columnas del Excel se leyeron, en una línea. */
export function columnsReadText(file: CommissionPaymentsImportFile): string {
  const c = file.columns;
  const parts = [`ID: ${c.id}`];
  if (c.paidAt) parts.push(`fecha de pago: ${c.paidAt}`);
  if (c.subtotal) parts.push(`comisión: ${c.subtotal}`);
  if (c.isr) parts.push(`ISR: ${c.isr}`);
  if (c.net) parts.push(`neto: ${c.net}`);
  if (c.reference) parts.push(`referencia: ${c.reference}`);
  return parts.join(' · ');
}

/** Avisos sobre lo que el archivo NO trae o no se pudo leer. */
export function importWarnings(file: CommissionPaymentsImportFile, defaultPaidAt: string): string[] {
  const out: string[] = [];
  const c = file.columns;
  if (file.headerRow === 0) {
    out.push(`No encontré encabezados en la hoja: tomé la ${c.id.toLowerCase()} como el ID. Ponle el título «ID» a esa columna para que no haya duda.`);
  }
  if (!c.paidAt) {
    out.push(
      defaultPaidAt
        ? `El archivo no trae columna de fecha de pago: todos los renglones toman la fecha que capturaste (${dmy(defaultPaidAt)}).`
        : 'El archivo no trae columna de fecha de pago: captura arriba la fecha del depósito y vuelve a ver la vista previa.',
    );
  }
  if (!c.subtotal && !c.isr && !c.net) {
    out.push('El archivo no trae importes (GANANCIA, ISR, TOTAL): no se coteja nada; se registran los importes que calculó el sistema.');
  }
  if (file.invalid.length > 0) {
    const where = file.invalid
      .slice(0, 8)
      .map((r) => r.row)
      .join(', ');
    out.push(
      `${file.invalid.length === 1 ? 'Un renglón trae' : `${file.invalid.length} renglones traen`} en la columna del ID algo que no es un número de distribuidor (renglón ${where}${file.invalid.length > 8 ? '…' : ''}): no se toman en cuenta.`,
    );
  }
  return out;
}
