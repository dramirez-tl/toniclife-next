// statement-movements.ts — Estado de cuenta del distribuidor, etapas 2 y 3 (lógica PURA, cubierta por vitest).
//
// Etapa 2: movimientos manuales de Tesorería (adeudo anterior, pago hecho por fuera, ajustes).
// Etapa 3: recibo libre («timbrado libre»): un recibo de nómina por un importe capturado, con el ISR
// calculado por el sistema o capturado por Tesorería, que puede cubrir comisiones y bonos pendientes
// o adeudos manuales.
//
// Decisiones de Sistemas (Diego, 7-dic-2026): ISR calculado O capturado; lo cubierto queda pagado con
// ese recibo; se capturan pagos y adeudos manuales; lo usa quien tiene el permiso de Tesorería.
//
// Aquí NO se calcula dinero: el ISR, el neto, los totales y la validación final son del servidor. Lo
// único que se suma en el navegador son los subtotales de lo elegido, para pre-llenar el formulario.

import type {
  CreateStatementEntryInput,
  DistributorStatement,
  FreeReceiptInput,
  FreeReceiptIsrCalculation,
  FreeReceiptIsrMode,
  FreeReceiptPreview,
  FreeReceiptStampResult,
  StatementCapabilities,
  StatementCommission,
  StatementConcept,
  StatementEntryType,
  StatementFreeReceipt,
  StatementKitBonusGroup,
  StatementManualEntry,
} from '@/types/distributor-statement';
import { receiptStatusBucket, receiptView, shortUuid, type ReceiptView } from './distributor-statement';
import { satRejectionHint } from './payroll-receiver';

const upper = (value: string | null | undefined): string => (value ?? '').trim().toUpperCase();
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const isYmd = (value: string | null | undefined): value is string => {
  if (!value || !YMD.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
};
/** Días naturales entre dos fechas YYYY-MM-DD (b − a). */
const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

// Límites que valida el servidor (mismos números, para avisar antes de enviar).
export const STATEMENT_NOTES_MIN = 5;
export const STATEMENT_NOTES_MAX = 500;
export const STATEMENT_REFERENCE_MAX = 100;
export const STATEMENT_REASON_MIN = 5;
export const STATEMENT_REASON_MAX = 300;
export const FREE_RECEIPT_DESCRIPTION_MIN = 5;
export const FREE_RECEIPT_DESCRIPTION_MAX = 100;
export const FREE_RECEIPT_PERIOD_MAX_DAYS = 366;

// ================================
// Qué se puede hacer (capabilities)
// ================================

export const FREE_RECEIPTS_OFF_TEXT =
  'El timbrado libre está apagado: lo enciende Sistemas cuando Contabilidad lo autorice.';
export const MIGRATION_PENDING_TEXT =
  'Esta función todavía no está habilitada en el servidor. Avisa a Sistemas para que la habilite.';
export const READ_ONLY_TEXT = 'Tu sesión solo puede consultar: no puede capturar movimientos ni recibos libres.';

export interface StatementAbilities {
  /** El servidor ya trae las etapas 2 y 3 (si no, las dos tarjetas ni se muestran). */
  available: boolean;
  migrationPending: boolean;
  /** «Agregar movimiento» y «Revertir» un movimiento. */
  canWriteEntries: boolean;
  /** Abrir el diálogo «Timbrado libre» (con el timbrado apagado solo sirve la vista previa). */
  canOpenFreeReceipt: boolean;
  canRegisterFreeReceipt: boolean;
  canStampFreeReceipt: boolean;
  /** Revertir un recibo libre sin recibo vigente (permitido aunque el timbrado esté apagado). */
  canRevertFreeReceipt: boolean;
  /** Aviso general de las dos tarjetas (función sin habilitar o sesión de solo consulta). */
  notice: string | null;
  /** Por qué no se puede registrar ni timbrar un recibo libre, aunque sí se pueda capturar lo demás. */
  freeReceiptNotice: string | null;
}

/** Traduce `capabilities` del servidor a lo que la pantalla deja hacer. */
export function statementAbilities(capabilities: StatementCapabilities | null | undefined): StatementAbilities {
  if (!capabilities) {
    return {
      available: false,
      migrationPending: false,
      canWriteEntries: false,
      canOpenFreeReceipt: false,
      canRegisterFreeReceipt: false,
      canStampFreeReceipt: false,
      canRevertFreeReceipt: false,
      notice: null,
      freeReceiptNotice: null,
    };
  }
  const migrationPending = capabilities.migrationPending === true;
  const canWrite = capabilities.canWrite === true && !migrationPending;
  const enabled = capabilities.freeReceiptsEnabled === true;
  return {
    available: true,
    migrationPending,
    canWriteEntries: canWrite,
    canOpenFreeReceipt: canWrite,
    canRegisterFreeReceipt: canWrite && enabled,
    canStampFreeReceipt: canWrite && enabled,
    canRevertFreeReceipt: canWrite,
    notice: migrationPending ? MIGRATION_PENDING_TEXT : capabilities.canWrite === true ? null : READ_ONLY_TEXT,
    freeReceiptNotice: canWrite && !enabled ? FREE_RECEIPTS_OFF_TEXT : null,
  };
}

/** Mensaje de un error de escritura: los dos códigos de «función apagada» usan el texto de la pantalla. */
export function statementWriteErrorText(code: string | null | undefined, serverMessage: string): string {
  if (code === 'MIGRATION_PENDING') return MIGRATION_PENDING_TEXT;
  if (code === 'FREE_RECEIPTS_DISABLED') return FREE_RECEIPTS_OFF_TEXT;
  return serverMessage;
}

// ================================
// Etapa 2 — movimientos manuales
// ================================

export const ENTRY_TYPE_ORDER: readonly StatementEntryType[] = ['debt', 'payment', 'adjustment_credit', 'adjustment_debit'];

export const ENTRY_TYPE_LABELS: Record<StatementEntryType, string> = {
  debt: 'Adeudo anterior',
  payment: 'Pago hecho por fuera',
  adjustment_credit: 'Ajuste a favor',
  adjustment_debit: 'Ajuste en contra',
};

/** Qué le hace cada tipo a los totales, en palabras. */
export const ENTRY_TYPE_HINTS: Record<StatementEntryType, string> = {
  debt: 'La empresa le debe ese importe de antes: suma a «Por pagar».',
  payment: 'Ya se le pagó fuera del sistema: suma a «Pagado» y resta de «Por pagar».',
  adjustment_credit: 'Corrección a su favor: suma a «Por pagar».',
  adjustment_debit: 'Corrección en su contra: resta de «Por pagar».',
};

export const CONCEPT_ORDER: readonly StatementConcept[] = ['commission', 'kit_bonus', 'rank_bonus', 'cedea_bonus', 'other'];

export const CONCEPT_LABELS: Record<StatementConcept, string> = {
  commission: 'Comisión',
  kit_bonus: 'Bono de inscripción',
  rank_bonus: 'Bono de rango',
  cedea_bonus: 'Bono CEDEA',
  other: 'Otro',
};

export const entryTypeLabel = (type: string | null | undefined): string =>
  ENTRY_TYPE_LABELS[type as StatementEntryType] ?? String(type ?? '—');
export const conceptLabel = (concept: string | null | undefined): string =>
  CONCEPT_LABELS[concept as StatementConcept] ?? String(concept ?? '—');

export interface EntryAmountView {
  /** Signo frente a «Por pagar». */
  sign: '+' | '−';
  tone: 'up' | 'down';
  /** Efecto en los totales, corto. */
  effect: string;
}

/** Cómo se lee el importe de un movimiento (siempre llega positivo: el signo lo da el tipo). */
export function entryAmountView(type: string | null | undefined): EntryAmountView {
  switch (type) {
    case 'debt':
      return { sign: '+', tone: 'up', effect: 'Suma a «Por pagar»' };
    case 'adjustment_credit':
      return { sign: '+', tone: 'up', effect: 'Suma a «Por pagar»' };
    case 'adjustment_debit':
      return { sign: '−', tone: 'down', effect: 'Resta de «Por pagar»' };
    case 'payment':
      return { sign: '−', tone: 'down', effect: 'Suma a «Pagado» y resta de «Por pagar»' };
    default:
      return { sign: '+', tone: 'up', effect: '' };
  }
}

export type EntryState = 'live' | 'covered' | 'reverted';

/** Vivo, cubierto por un recibo libre vivo, o revertido. */
export function entryState(entry: Pick<StatementManualEntry, 'revertedAt' | 'freeReceiptId'>): EntryState {
  if (entry.revertedAt) return 'reverted';
  return entry.freeReceiptId ? 'covered' : 'live';
}

/**
 * Qué le hace el movimiento a los totales, en palabras. Uno revertido no hace nada (null) y un adeudo
 * que cubre un recibo libre ya no está pendiente: lo pagado lo aporta ese recibo.
 */
export function entryEffectText(entry: Pick<StatementManualEntry, 'entryType' | 'revertedAt' | 'freeReceiptId'>): string | null {
  const state = entryState(entry);
  if (state === 'reverted') return null;
  if (state === 'covered') return 'Ya no cuenta en «Por pagar»';
  return entryAmountView(entry.entryType).effect || null;
}

/** Un movimiento se revierte si está vivo y ningún recibo libre lo cubre (ahí se revierte el recibo). */
export function entryCanRevert(
  entry: Pick<StatementManualEntry, 'revertedAt' | 'freeReceiptId'>,
  abilities: Pick<StatementAbilities, 'canWriteEntries'>,
): boolean {
  return abilities.canWriteEntries && entryState(entry) === 'live';
}

/** "1,234.50" → 1234.5. Mayor que cero y con dos decimales como máximo; si no, null. */
export function parseMoneyInput(text: string | null | undefined): number | null {
  const clean = (text ?? '').replace(/[$\s,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? round2(n) : null;
}

/** Igual que parseMoneyInput pero acepta cero (un ISR capturado puede ser 0). */
export function parseMoneyInputAllowZero(text: string | null | undefined): number | null {
  const clean = (text ?? '').replace(/[$\s,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? round2(n) : null;
}

export interface EntryDraft {
  entryType: StatementEntryType | '';
  concept: StatementConcept | '';
  /** '' = sin periodo. */
  periodId: string;
  /** YYYY-MM-DD */
  entryDate: string;
  amount: string;
  reference: string;
  notes: string;
}

export const EMPTY_ENTRY_DRAFT: EntryDraft = {
  entryType: '',
  concept: '',
  periodId: '',
  entryDate: '',
  amount: '',
  reference: '',
  notes: '',
};

export type EntryDraftErrors = Partial<Record<'entryType' | 'concept' | 'entryDate' | 'amount' | 'reference' | 'notes', string>>;

function notesError(text: string, what: string, min: number, max: number): string | undefined {
  const length = text.trim().length;
  if (length === 0) return `Escribe ${what}.`;
  if (length < min) return `Escribe ${what} con al menos ${min} caracteres.`;
  if (length > max) return `Máximo ${max} caracteres (llevas ${length}).`;
  return undefined;
}

/** Lo que le falta al formulario de un movimiento (mismas reglas que el servidor, para avisar antes). */
export function entryDraftErrors(draft: EntryDraft, ctx: { today: string }): EntryDraftErrors {
  const errors: EntryDraftErrors = {};
  if (!draft.entryType) errors.entryType = 'Elige qué movimiento es.';
  if (!draft.concept) errors.concept = 'Elige de qué es.';
  if (!isYmd(draft.entryDate)) errors.entryDate = 'Elige la fecha.';
  else if (draft.entryDate > ctx.today) errors.entryDate = 'La fecha no puede ser posterior a hoy.';
  if (parseMoneyInput(draft.amount) === null) errors.amount = 'Importe mayor que cero, con dos decimales como máximo.';
  if (draft.reference.trim().length > STATEMENT_REFERENCE_MAX) {
    errors.reference = `Máximo ${STATEMENT_REFERENCE_MAX} caracteres.`;
  }
  const notes = notesError(draft.notes, 'el motivo', STATEMENT_NOTES_MIN, STATEMENT_NOTES_MAX);
  if (notes) errors.notes = notes;
  return errors;
}

export const hasDraftErrors = (errors: Record<string, string | undefined>): boolean =>
  Object.values(errors).some((message) => !!message);

/** Cuerpo de POST …/entries a partir de un formulario ya validado. */
export function entryInputFromDraft(draft: EntryDraft): CreateStatementEntryInput {
  const reference = draft.reference.trim();
  return {
    entryType: draft.entryType as StatementEntryType,
    concept: draft.concept as StatementConcept,
    ...(draft.periodId ? { periodId: draft.periodId } : {}),
    entryDate: draft.entryDate,
    amount: parseMoneyInput(draft.amount) ?? 0,
    ...(reference ? { reference } : {}),
    notes: draft.notes.trim(),
  };
}

/** Motivo de una reversión: obligatorio, de 5 a 300 caracteres. */
export function revertReasonError(reason: string): string | null {
  return notesError(reason, 'por qué se revierte', STATEMENT_REASON_MIN, STATEMENT_REASON_MAX) ?? null;
}

// ================================
// Etapa 3 — recibo libre: qué puede cubrir
// ================================

/** El recibo de nómina solo lo emite la empresa a quien cobra como asimilado, en pesos. */
const isPayrollRow = (regime: string | null | undefined, currency: string | null | undefined): boolean =>
  upper(regime) === 'ASIMILADOS' && (upper(currency) || 'MXN') === 'MXN';

/** Comisiones que un recibo libre puede cubrir: periodo cerrado, sin pagar, sin depósito ni recibo libre. */
export function coverableCommissions(statement: Pick<DistributorStatement, 'commissions'>): StatementCommission[] {
  return (statement.commissions ?? []).filter(
    (row) =>
      row.bucket === 'pending' &&
      isPayrollRow(row.taxRegime, row.currencyCode) &&
      !row.receiptPayment &&
      !row.freeReceiptId &&
      num(row.subtotal) > 0,
  );
}

/** Semanas de bono de inscripción pendientes que un recibo libre puede cubrir completas. */
export function coverableKitGroups(statement: Pick<DistributorStatement, 'kitBonuses'>): StatementKitBonusGroup[] {
  return (statement.kitBonuses ?? []).filter(
    (group) =>
      group.status === 'pending' &&
      isPayrollRow(group.regime, group.currencyCode) &&
      !group.freeReceiptId &&
      (group.items ?? []).length > 0 &&
      num(group.subtotal) > 0,
  );
}

/** Adeudos manuales que un recibo libre puede cubrir: vivos, en pesos y sin otro recibo libre. */
export function coverableDebts(statement: Pick<DistributorStatement, 'manualEntries'>): StatementManualEntry[] {
  return (statement.manualEntries ?? []).filter(
    (entry) => entry.entryType === 'debt' && entryState(entry) === 'live' && (upper(entry.currencyCode) || 'MXN') === 'MXN',
  );
}

/**
 * Qué cubre el recibo: nada, partidas del sistema (comisiones y bonos, juntos si se quiere) o
 * adeudos manuales. El servidor no deja mezclar partidas del sistema con adeudos.
 */
export type CoverMode = 'none' | 'system' | 'debts';

export interface CoverSelection {
  mode: CoverMode;
  commissionIds: string[];
  /** `key` de cada semana de bono elegida (se cubre la semana completa). */
  kitGroupKeys: string[];
  entryIds: string[];
}

export const EMPTY_COVER_SELECTION: CoverSelection = { mode: 'none', commissionIds: [], kitGroupKeys: [], entryIds: [] };

type CoverStatement = Pick<DistributorStatement, 'commissions' | 'kitBonuses' | 'manualEntries'>;

/** Lo elegido que SIGUE siendo cubrible (si el estado de cuenta cambió, lo que ya no aplica se ignora). */
function selectedRows(statement: CoverStatement, selection: CoverSelection) {
  const commissions = selection.mode === 'system' ? coverableCommissions(statement).filter((r) => selection.commissionIds.includes(r.commissionId)) : [];
  const kitGroups = selection.mode === 'system' ? coverableKitGroups(statement).filter((g) => selection.kitGroupKeys.includes(g.key)) : [];
  const debts = selection.mode === 'debts' ? coverableDebts(statement).filter((e) => selection.entryIds.includes(e.entryId)) : [];
  return { commissions, kitGroups, debts };
}

/** Cuántas partidas hay elegidas (según el modo). */
export function selectionCount(statement: CoverStatement, selection: CoverSelection): number {
  const rows = selectedRows(statement, selection);
  return rows.commissions.length + rows.kitGroups.length + rows.debts.length;
}

/** Líneas de kit (itemId) de las semanas elegidas: es lo que pide el servidor. */
export function selectedKitItemIds(statement: CoverStatement, selection: CoverSelection): string[] {
  return selectedRows(statement, selection).kitGroups.flatMap((group) => group.items.map((item) => item.itemId));
}

/**
 * Subtotal del recibo cuando cubre partidas del sistema: la suma de sus subtotales (así lo exige el
 * servidor, que la vuelve a calcular). Sin partidas del sistema elegidas ⇒ null (el subtotal se captura).
 */
export function selectionSubtotal(statement: CoverStatement, selection: CoverSelection): number | null {
  if (selection.mode !== 'system') return null;
  const rows = selectedRows(statement, selection);
  if (rows.commissions.length + rows.kitGroups.length === 0) return null;
  return round2(
    rows.commissions.reduce((sum, row) => sum + num(row.subtotal), 0) + rows.kitGroups.reduce((sum, group) => sum + num(group.subtotal), 0),
  );
}

/** Suma de los adeudos elegidos (son importes NETOS: sirve de referencia, el subtotal se captura). */
export function selectionDebtTotal(statement: CoverStatement, selection: CoverSelection): number | null {
  if (selection.mode !== 'debts') return null;
  const rows = selectedRows(statement, selection);
  if (rows.debts.length === 0) return null;
  return round2(rows.debts.reduce((sum, entry) => sum + num(entry.amount), 0));
}

/** Fechas que abarcan las semanas de bono elegidas (para proponer el periodo del recibo), o null. */
export function selectionDateRange(statement: CoverStatement, selection: CoverSelection): { from: string; to: string } | null {
  const dates: string[] = [];
  for (const group of selectedRows(statement, selection).kitGroups) {
    if (isYmd(group.weekStart) && isYmd(group.weekEnd)) dates.push(group.weekStart, group.weekEnd);
    else for (const item of group.items) if (isYmd((item.purchaseDate ?? '').slice(0, 10))) dates.push(item.purchaseDate.slice(0, 10));
  }
  if (dates.length === 0) return null;
  dates.sort();
  return { from: dates[0], to: dates[dates.length - 1] };
}

/**
 * Concepto que corresponde a lo elegido: solo comisiones, solo bonos, o mezcla («Otro»). Con adeudos,
 * el concepto que comparten (o «Otro» si son de conceptos distintos). Sin nada elegido, null.
 */
export function selectionConcept(statement: CoverStatement, selection: CoverSelection): StatementConcept | null {
  const rows = selectedRows(statement, selection);
  if (rows.commissions.length > 0 && rows.kitGroups.length > 0) return 'other';
  if (rows.commissions.length > 0) return 'commission';
  if (rows.kitGroups.length > 0) return 'kit_bonus';
  if (rows.debts.length > 0) {
    const concepts = Array.from(new Set(rows.debts.map((entry) => entry.concept)));
    return concepts.length === 1 && CONCEPT_ORDER.includes(concepts[0]) ? concepts[0] : 'other';
  }
  return null;
}

/**
 * Periodo de referencia que corresponde a lo elegido: el de las comisiones (sin bonos) o el de los
 * adeudos cuando TODOS son del mismo periodo; en cualquier otro caso null (lo decide Tesorería).
 */
export function selectionPeriodId(statement: CoverStatement, selection: CoverSelection): string | null {
  const rows = selectedRows(statement, selection);
  if (rows.kitGroups.length > 0) return null;
  const periods = rows.commissions.length > 0 ? rows.commissions.map((row) => row.periodId) : rows.debts.map((entry) => entry.periodId);
  if (periods.length === 0 || periods.some((id) => !(id ?? '').trim())) return null;
  const ids = Array.from(new Set(periods.map((id) => (id as string).trim())));
  return ids.length === 1 ? ids[0] : null;
}

/** Un periodo del selector (lo que manda el API de periodos). */
export interface PeriodOption {
  id: string;
  name: string;
  /** YYYY-MM-DD, o null si el API no mandó sus fechas. */
  startDate: string | null;
  endDate: string | null;
}

type PeriodLike = { id: string; code?: string | null; name?: string | null; startDate?: string | null; endDate?: string | null };

/**
 * Periodos que ofrece el selector: los del API (en su orden) y, al final, los de las comisiones del
 * estado de cuenta que el API no haya mandado (para que un periodo propuesto siempre tenga nombre).
 */
export function periodOptions(periods: readonly PeriodLike[] | null | undefined, statement: Pick<DistributorStatement, 'commissions'>): PeriodOption[] {
  const out: PeriodOption[] = [];
  const seen = new Set<string>();
  const day = (value: string | null | undefined): string | null => {
    const s = (value ?? '').slice(0, 10);
    return isYmd(s) ? s : null;
  };
  for (const period of periods ?? []) {
    const id = (period.id ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: (period.name ?? '').trim() || (period.code ?? '').trim() || id, startDate: day(period.startDate), endDate: day(period.endDate) });
  }
  for (const row of statement.commissions ?? []) {
    const id = (row.periodId ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: (row.periodName ?? '').trim() || id, startDate: null, endDate: null });
  }
  return out;
}

/** Fechas de un periodo del selector (las dicta el API: aquí no se calculan), o null si no las trae. */
export function periodDateRange(options: readonly PeriodOption[], periodId: string | null | undefined): { from: string; to: string } | null {
  const found = options.find((option) => option.id === (periodId ?? ''));
  if (!found || !found.startDate || !found.endDate || found.startDate > found.endDate) return null;
  return { from: found.startDate, to: found.endDate };
}

// ================================
// Etapa 3 — recibo libre: formulario
// ================================

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "2026-10-12" → "12 oct 2026" (sin depender del idioma del navegador). */
export function shortDateEs(ymd: string | null | undefined): string {
  if (!isYmd(ymd)) return '';
  const [y, m, d] = ymd.split('-');
  return `${Number(d)} ${MONTHS_ES[Number(m) - 1]} ${y}`;
}

/**
 * Texto de la percepción que se propone: «Bono de inscripción del 12 oct 2026 al 29 nov 2026».
 * Es lo que sale impreso en el recibo; Tesorería lo puede cambiar. Máximo 100 caracteres.
 */
export function defaultFreeReceiptDescription(
  concept: string | null | undefined,
  periodStart: string | null | undefined,
  periodEnd: string | null | undefined,
): string {
  const label = concept && concept !== 'other' ? conceptLabel(concept) : 'Pago';
  const from = shortDateEs(periodStart);
  const to = shortDateEs(periodEnd);
  const text = from && to ? (from === to ? `${label} del ${from}` : `${label} del ${from} al ${to}`) : from ? `${label} del ${from}` : label;
  return text.slice(0, FREE_RECEIPT_DESCRIPTION_MAX);
}

export interface FreeReceiptDraft {
  concept: StatementConcept | '';
  description: string;
  /** '' = sin periodo de referencia. */
  periodId: string;
  periodStart: string;
  periodEnd: string;
  paidAt: string;
  reference: string;
  notes: string;
  /** Solo se captura cuando el recibo NO cubre partidas del sistema. */
  subtotal: string;
  isrMode: FreeReceiptIsrMode;
  /** Solo cuando `isrMode` es `captured`. */
  isr: string;
}

export const EMPTY_FREE_RECEIPT_DRAFT: FreeReceiptDraft = {
  concept: '',
  description: '',
  periodId: '',
  periodStart: '',
  periodEnd: '',
  paidAt: '',
  reference: '',
  notes: '',
  subtotal: '',
  isrMode: 'calculated',
  isr: '',
};

export type FreeReceiptDraftErrors = Partial<
  Record<'concept' | 'description' | 'periodStart' | 'periodEnd' | 'paidAt' | 'reference' | 'notes' | 'subtotal' | 'isr' | 'covers', string>
>;

/** Subtotal con el que se enviará el recibo: la suma de lo cubierto, o lo capturado. */
export function draftSubtotal(draft: FreeReceiptDraft, statement: CoverStatement, selection: CoverSelection): number | null {
  if (selection.mode === 'system') return selectionSubtotal(statement, selection);
  return parseMoneyInput(draft.subtotal);
}

/** Lo que le falta al formulario del recibo libre (mismas reglas que el servidor, para avisar antes). */
export function freeReceiptDraftErrors(
  draft: FreeReceiptDraft,
  statement: CoverStatement,
  selection: CoverSelection,
  ctx: { today: string },
): FreeReceiptDraftErrors {
  const errors: FreeReceiptDraftErrors = {};
  if (!draft.concept) errors.concept = 'Elige de qué es el recibo.';

  const description = draft.description.trim().length;
  if (description < FREE_RECEIPT_DESCRIPTION_MIN) errors.description = `Escribe la descripción (al menos ${FREE_RECEIPT_DESCRIPTION_MIN} caracteres).`;
  else if (description > FREE_RECEIPT_DESCRIPTION_MAX) errors.description = `Máximo ${FREE_RECEIPT_DESCRIPTION_MAX} caracteres (llevas ${description}).`;

  const startOk = isYmd(draft.periodStart);
  const endOk = isYmd(draft.periodEnd);
  if (!startOk) errors.periodStart = 'Elige desde qué día ampara el recibo.';
  if (!endOk) errors.periodEnd = 'Elige hasta qué día ampara el recibo.';
  if (startOk && endOk) {
    if (draft.periodStart > draft.periodEnd) errors.periodEnd = 'No puede ser anterior al primer día.';
    else if (daysBetween(draft.periodStart, draft.periodEnd) + 1 > FREE_RECEIPT_PERIOD_MAX_DAYS) {
      errors.periodEnd = `El periodo no puede pasar de ${FREE_RECEIPT_PERIOD_MAX_DAYS} días.`;
    }
  }

  if (!isYmd(draft.paidAt)) errors.paidAt = 'Elige la fecha del depósito.';
  else if (draft.paidAt > ctx.today) errors.paidAt = 'La fecha del depósito no puede ser posterior a hoy.';
  else if (startOk && draft.paidAt < draft.periodStart) errors.paidAt = 'El depósito no puede ser anterior al primer día del periodo.';

  if (selection.mode !== 'none' && selectionCount(statement, selection) === 0) {
    errors.covers = selection.mode === 'system' ? 'Elige al menos una comisión o una semana de bono.' : 'Elige al menos un adeudo.';
  }

  const subtotal = draftSubtotal(draft, statement, selection);
  if (selection.mode !== 'system' && subtotal === null) errors.subtotal = 'Importe mayor que cero, con dos decimales como máximo.';

  if (draft.isrMode === 'captured') {
    const isr = parseMoneyInputAllowZero(draft.isr);
    if (isr === null) errors.isr = 'Captura el ISR retenido (cero o más, con dos decimales como máximo).';
    else if (subtotal !== null && isr >= subtotal) errors.isr = 'El ISR debe ser menor que el subtotal.';
  }

  if (draft.reference.trim().length > STATEMENT_REFERENCE_MAX) errors.reference = `Máximo ${STATEMENT_REFERENCE_MAX} caracteres.`;
  const notes = notesError(draft.notes, 'el motivo', STATEMENT_NOTES_MIN, STATEMENT_NOTES_MAX);
  if (notes) errors.notes = notes;
  return errors;
}

/** Cuerpo de la vista previa y del registro a partir de un formulario ya validado. */
export function freeReceiptInputFromDraft(
  draft: FreeReceiptDraft,
  statement: CoverStatement & Pick<DistributorStatement, 'bonusRange'>,
  selection: CoverSelection,
): FreeReceiptInput {
  const rows = selectedRows(statement, selection);
  const reference = draft.reference.trim();
  const kitBonusItemIds = selectedKitItemIds(statement, selection);
  const covers =
    selection.mode === 'system'
      ? {
          ...(rows.commissions.length > 0 ? { commissionIds: rows.commissions.map((row) => row.commissionId) } : {}),
          ...(kitBonusItemIds.length > 0 ? { kitBonusItemIds } : {}),
        }
      : selection.mode === 'debts'
        ? { entryIds: rows.debts.map((entry) => entry.entryId) }
        : null;
  const isr = draft.isrMode === 'captured' ? parseMoneyInputAllowZero(draft.isr) : null;
  // Con bonos, el servidor los busca en el MISMO rango de fechas que usó esta pantalla.
  const range = kitBonusItemIds.length > 0 && isYmd(statement.bonusRange?.from) && isYmd(statement.bonusRange?.to) ? statement.bonusRange : null;
  return {
    concept: draft.concept as StatementConcept,
    description: draft.description.trim(),
    ...(draft.periodId ? { periodId: draft.periodId } : {}),
    periodStart: draft.periodStart,
    periodEnd: draft.periodEnd,
    subtotal: draftSubtotal(draft, statement, selection) ?? 0,
    isrMode: draft.isrMode,
    ...(isr !== null ? { isr } : {}),
    paidAt: draft.paidAt,
    ...(reference ? { reference } : {}),
    notes: draft.notes.trim(),
    ...(covers && Object.keys(covers).length > 0 ? { covers } : {}),
    ...(range ? { bonusFrom: range.from, bonusTo: range.to } : {}),
  };
}

/** Huella del formulario: si cambia, la vista previa ya no vale y hay que volver a pedirla. */
export function freeReceiptDraftKey(draft: FreeReceiptDraft, selection: CoverSelection): string {
  return JSON.stringify([
    draft.concept,
    draft.description.trim(),
    draft.periodId,
    draft.periodStart,
    draft.periodEnd,
    draft.paidAt,
    draft.reference.trim(),
    draft.notes.trim(),
    selection.mode === 'system' ? '' : draft.subtotal.trim(),
    draft.isrMode,
    draft.isrMode === 'captured' ? draft.isr.trim() : '',
    selection.mode,
    [...selection.commissionIds].sort(),
    [...selection.kitGroupKeys].sort(),
    [...selection.entryIds].sort(),
  ]);
}

// ================================
// Etapa 3 — recibo libre: lectura
// ================================

export interface IsrModeView {
  label: string;
  /** Diferencia contra lo que calcula el sistema, en palabras; null si no hay. */
  detail: string | null;
}

/**
 * Cómo se dice de dónde salió el ISR. `formatDifference` da formato al importe (lo pone la pantalla).
 * La diferencia es ISR usado − ISR de la tarifa: positiva = se retuvo de más.
 */
export function isrModeView(
  row: { isrMode: string | null | undefined; isr: number; calculatedIsr: number },
  formatDifference: (amount: number) => string,
): IsrModeView {
  if (row.isrMode !== 'captured') return { label: 'Lo calculó el sistema', detail: null };
  const difference = round2(num(row.isr) - num(row.calculatedIsr));
  if (Math.abs(difference) < 0.01) return { label: 'Capturado por Tesorería', detail: 'Igual al que calcula el sistema.' };
  return {
    label: 'Capturado por Tesorería',
    detail: `${formatDifference(Math.abs(difference))} ${difference > 0 ? 'más' : 'menos'} que lo que calcula el sistema (${formatDifference(num(row.calculatedIsr))}).`,
  };
}

export type FreeReceiptRowState = 'reverted' | 'to_stamp' | 'in_progress' | 'stamped' | 'rejected' | 'cancel_pending' | 'cancelled';

/** En qué va un recibo libre: revertido, por timbrar, timbrándose, timbrado, rechazado o cancelado. */
export function freeReceiptRowState(receipt: Pick<StatementFreeReceipt, 'revertedAt' | 'receipt'>): FreeReceiptRowState {
  if (receipt.revertedAt) return 'reverted';
  if (!receipt.receipt) return 'to_stamp';
  switch (receiptStatusBucket(receipt.receipt.status)) {
    case 'stamped':
      return 'stamped';
    case 'rejected':
      return 'rejected';
    case 'cancelled':
      return 'cancelled';
    case 'cancel_pending':
      return 'cancel_pending';
    default:
      // «En proceso» y cualquier estatus que no se conozca: no se ofrece timbrar otra vez ni revertir.
      return 'in_progress';
  }
}

export const FREE_RECEIPT_STATE_LABELS: Record<FreeReceiptRowState, string> = {
  reverted: 'Revertido',
  to_stamp: 'Por timbrar',
  in_progress: 'Timbrando…',
  stamped: 'Timbrado',
  rejected: 'Rechazado',
  cancel_pending: 'Cancelación en proceso',
  cancelled: 'Recibo cancelado',
};

export interface FreeReceiptActions {
  canStamp: boolean;
  /** «Timbrar» la primera vez; «Volver a timbrar» tras un rechazo o una cancelación. */
  stampLabel: string;
  /** Por qué no se puede timbrar aunque el recibo esté por timbrar (timbrado apagado…). */
  stampBlockedReason: string | null;
  canDownload: boolean;
  canRevert: boolean;
  revertBlockedReason: string | null;
}

/** Qué se puede hacer con un recibo libre según en qué va y lo que permite la sesión. */
export function freeReceiptActions(
  receipt: Pick<StatementFreeReceipt, 'revertedAt' | 'receipt'>,
  abilities: Pick<StatementAbilities, 'canStampFreeReceipt' | 'canRevertFreeReceipt' | 'freeReceiptNotice'>,
): FreeReceiptActions {
  const state = freeReceiptRowState(receipt);
  const stampable = state === 'to_stamp' || state === 'rejected' || state === 'cancelled';
  const live = state === 'in_progress' || state === 'stamped' || state === 'cancel_pending';
  return {
    canStamp: stampable && abilities.canStampFreeReceipt,
    stampLabel: state === 'to_stamp' ? 'Timbrar' : 'Volver a timbrar',
    stampBlockedReason: stampable && !abilities.canStampFreeReceipt ? abilities.freeReceiptNotice : null,
    canDownload: state === 'stamped' && !!receipt.receipt?.uuid,
    canRevert: stampable && abilities.canRevertFreeReceipt,
    revertBlockedReason: live
      ? state === 'stamped'
        ? 'Tiene un recibo timbrado: para revertirlo primero hay que cancelar ese recibo en Facturación.'
        : 'Su recibo está en proceso: espera a que termine.'
      : null,
  };
}

export interface StampOutcome {
  kind: 'stamped' | 'in_progress' | 'rejected';
  /** Lo que se le dice a Tesorería. */
  message: string;
}

/**
 * Qué pasó al pedir el timbre. El servidor contesta 200 también cuando el SAT o el proveedor lo
 * rechazan (el motivo viene en `error`): eso NO es un éxito. Un rechazo conocido del SAT se dice en
 * palabras de qué dato corregir.
 */
export function stampOutcome(result: Pick<FreeReceiptStampResult, 'status' | 'uuid' | 'error'>): StampOutcome {
  const bucket = receiptStatusBucket(result.status);
  const error = (result.error ?? '').trim();
  if (error || bucket === 'rejected') {
    return {
      kind: 'rejected',
      message: satRejectionHint(error)?.text ?? (error || 'El SAT o el proveedor de timbrado rechazó el recibo. El motivo queda en la lista.'),
    };
  }
  if (bucket === 'stamped' && result.uuid) return { kind: 'stamped', message: `Recibo timbrado: ${shortUuid(result.uuid)}…` };
  return { kind: 'in_progress', message: 'Recibo enviado a timbrar. Actualiza en un momento para ver el folio.' };
}

/** Cuántas partidas cubiertas se enseñan de entrada en un renglón (un recibo puede cubrir hasta 200). */
export const COVERS_VISIBLE = 3;

/**
 * Las partidas cubiertas que se enseñan y cuántas quedan plegadas. Nunca se pliega una sola: si solo
 * sobra una, se enseñan todas (`foldable` = hay tantas que se ofrece «ver más / ver menos»).
 */
export function splitCovers<T>(covers: readonly T[] | null | undefined, expanded: boolean): { visible: T[]; hidden: number; foldable: boolean } {
  const all = [...(covers ?? [])];
  const foldable = all.length > COVERS_VISIBLE + 1;
  if (expanded || !foldable) return { visible: all, hidden: 0, foldable };
  return { visible: all.slice(0, COVERS_VISIBLE), hidden: all.length - COVERS_VISIBLE, foldable };
}

/** Recibos vivos primero (del depósito más reciente al más antiguo) y los revertidos al final. */
export function sortFreeReceipts(receipts: readonly StatementFreeReceipt[] | null | undefined): StatementFreeReceipt[] {
  return [...(receipts ?? [])].sort((a, b) => {
    const ra = a.revertedAt ? 1 : 0;
    const rb = b.revertedAt ? 1 : 0;
    if (ra !== rb) return ra - rb;
    const byPaid = String(b.paidAt ?? '').localeCompare(String(a.paidAt ?? ''));
    return byPaid !== 0 ? byPaid : String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
  });
}

/** Por qué la vista previa no deja registrar; null = se puede registrar. */
export function previewBlockReason(
  preview: Pick<FreeReceiptPreview, 'enabled' | 'canCreate' | 'errors'> | null | undefined,
  abilities: Pick<StatementAbilities, 'canRegisterFreeReceipt' | 'freeReceiptNotice' | 'notice'>,
): string | null {
  if (!preview) return 'Primero pide la vista previa.';
  if ((preview.errors ?? []).length > 0) return 'Corrige lo que marca la vista previa.';
  if (!abilities.canRegisterFreeReceipt || preview.enabled === false) {
    return abilities.freeReceiptNotice ?? abilities.notice ?? FREE_RECEIPTS_OFF_TEXT;
  }
  if (preview.canCreate === false) return 'El servidor no permite registrar este recibo tal como está.';
  return null;
}

/** Nombre del archivo que se descarga: Recibo_libre_<número>_<fecha>.pdf|xml */
export function freeReceiptFilename(customerNumber: string | null | undefined, paidAt: string | null | undefined, ext: 'pdf' | 'xml'): string {
  const number = (customerNumber ?? '').replace(/[^0-9A-Za-z]/g, '') || 'distribuidor';
  const date = isYmd((paidAt ?? '').slice(0, 10)) ? (paidAt as string).slice(0, 10) : 'sin-fecha';
  return `Recibo_libre_${number}_${date}.${ext}`;
}

// ================================
// Etapa 3 — recibo libre: lo que el formulario propone solo
// ================================

/** Campos que Tesorería ya escribió a mano: esos no se vuelven a proponer. */
export interface FreeReceiptManualFields {
  concept: boolean;
  period: boolean;
  dates: boolean;
  description: boolean;
}

export const NO_MANUAL_FIELDS: FreeReceiptManualFields = { concept: false, period: false, dates: false, description: false };

/**
 * Propone concepto, periodo de referencia, fechas y descripción a partir de lo elegido en «¿Qué
 * cubre?». Lo que Tesorería ya escribió a mano no se toca; lo demás SIEMPRE sale de lo elegido (si
 * se quita la selección, la propuesta se retira en vez de quedarse vieja):
 *  - concepto: el de lo elegido (comisión, bono, el de los adeudos, o «Otro» si se mezclan);
 *  - periodo: el de las comisiones o de los adeudos elegidos cuando todos son del mismo;
 *  - fechas: las de las semanas de bono elegidas; si no hay, las del periodo de referencia;
 *  - descripción: «<concepto> del <primer día> al <último día>».
 */
export function proposeFreeReceiptDraft(
  draft: FreeReceiptDraft,
  statement: CoverStatement,
  selection: CoverSelection,
  manual: FreeReceiptManualFields,
  periods: readonly PeriodOption[],
): FreeReceiptDraft {
  const next: FreeReceiptDraft = { ...draft };
  if (!manual.concept) next.concept = selectionConcept(statement, selection) ?? '';
  if (!manual.period) next.periodId = selectionPeriodId(statement, selection) ?? '';
  if (!manual.dates) {
    const range = selectionDateRange(statement, selection) ?? periodDateRange(periods, next.periodId);
    next.periodStart = range?.from ?? '';
    next.periodEnd = range?.to ?? '';
  }
  if (!manual.description) {
    next.description = next.concept ? defaultFreeReceiptDescription(next.concept, next.periodStart, next.periodEnd) : '';
  }
  return next;
}

/** Los datos de nómina en la vista previa. Si el servidor ya lo dice como error, la lista no se repite. */
export function previewPayrollNote(
  preview: Pick<FreeReceiptPreview, 'payrollReady' | 'payrollMissing' | 'errors'>,
): { tone: 'ok' | 'warn' | 'hidden'; missing: string[] } {
  if (preview.payrollReady === true) return { tone: 'ok', missing: [] };
  if ((preview.errors ?? []).some((issue) => issue.code === 'FREE_RECEIPT_PAYROLL_DATA_MISSING')) return { tone: 'hidden', missing: [] };
  return { tone: 'warn', missing: (preview.payrollMissing ?? []).map((item) => String(item ?? '').trim()).filter(Boolean) };
}

// ================================
// Pantalla — anclas, renglones cubiertos y resumen
// ================================

/** id del renglón de un recibo libre: a donde llevan las marcas «Cubierto por recibo libre». */
export const freeReceiptAnchorId = (receiptId: string | null | undefined): string => `recibo-libre-${(receiptId ?? '').trim()}`;

/** Pastilla del estatus de un recibo libre: la de su comprobante cuando existe; si no, «Por timbrar» o «Revertido». */
export function freeReceiptStatusView(receipt: Pick<StatementFreeReceipt, 'revertedAt' | 'receipt'>): ReceiptView {
  const state = freeReceiptRowState(receipt);
  if (state === 'reverted') {
    return { tone: 'gray', text: FREE_RECEIPT_STATE_LABELS.reverted, title: 'Este recibo libre se revirtió: ya no cuenta.', detail: null };
  }
  if (!receipt.receipt) {
    return { tone: 'amber', text: FREE_RECEIPT_STATE_LABELS.to_stamp, title: 'Registrado; todavía no se timbra su recibo de nómina.', detail: null };
  }
  const view = receiptView(receipt.receipt);
  if (state === 'rejected') {
    // El rechazo del SAT llega en su idioma: si es uno conocido, se dice qué dato corregir.
    const hint = satRejectionHint(receipt.receipt.error);
    return hint ? { ...view, detail: hint.text } : view;
  }
  return view;
}

/**
 * Comprobante de un renglón del sistema (comisión o semana de bonos) que cubre un recibo libre: el
 * de ESE recibo libre, no «Sin recibo». null si el recibo no viene en el estado de cuenta (el
 * renglón enseña entonces su comprobante de siempre).
 */
export function coveredReceiptView(
  freeReceiptId: string | null | undefined,
  freeReceipts: readonly StatementFreeReceipt[] | null | undefined,
): ReceiptView | null {
  const id = (freeReceiptId ?? '').trim();
  if (!id) return null;
  const found = (freeReceipts ?? []).find((receipt) => receipt.receiptId === id);
  if (!found) return null;
  const view = freeReceiptStatusView(found);
  if (freeReceiptRowState(found) === 'to_stamp') {
    return { ...view, title: 'Lo cubre un recibo libre que todavía no se timbra (se timbra abajo, en «Recibos libres»).' };
  }
  return view;
}

export interface PendingTotalView {
  label: string;
  /** Siempre positivo: el sentido lo da la etiqueta. */
  amount: number;
  hint: string;
  overpaid: boolean;
}

/**
 * «Por pagar» del resumen. Con movimientos manuales lo pendiente puede quedar en NEGATIVO: se le
 * pagó más de lo que tiene ganado. Se enseña en positivo y con su nombre, no como «−$4,000 por pagar».
 */
export function pendingTotalView(pending: number | null | undefined): PendingTotalView {
  const value = round2(num(pending));
  if (value < 0) {
    return { label: 'Pagado de más', amount: Math.abs(value), hint: 'Se le pagó más de lo que tiene ganado', overpaid: true };
  }
  return { label: 'Por pagar', amount: value, hint: 'Sin pago registrado', overpaid: false };
}

/** Aviso bajo los totales cuando ya incluyen algo capturado a mano (lo vivo; lo revertido no cuenta). */
export function ledgerTotalsNote(statement: Pick<DistributorStatement, 'manualEntries' | 'freeReceipts'>): string | null {
  const entries = (statement.manualEntries ?? []).filter((entry) => !entry.revertedAt).length;
  const receipts = (statement.freeReceipts ?? []).filter((receipt) => !receipt.revertedAt).length;
  if (entries + receipts === 0) return null;
  const parts: string[] = [];
  if (entries > 0) parts.push(entries === 1 ? '1 movimiento manual' : `${entries} movimientos manuales`);
  if (receipts > 0) parts.push(receipts === 1 ? '1 recibo libre' : `${receipts} recibos libres`);
  return `Estos totales ya incluyen ${parts.join(' y ')} (${entries + receipts === 1 ? 'está' : 'están'} más abajo).`;
}

// =====================================================
// Etapa 3 — recibo libre: cómo salió el ISR y el total
// =====================================================
// El ISR lo calcula el SERVIDOR; aquí solo se arma el texto con sus sumandos y la resta del total.

const percentText = (rate: number): string =>
  `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 4 }).format(round2(num(rate) * 10000) / 100)} %`;

/** El renglón de la tarifa en palabras: «de $7,168.52 a $12,598.02» o «de $425,642.00 en adelante». */
export function isrBracketRangeText(
  bracket: NonNullable<FreeReceiptIsrCalculation['bracket']>,
  format: (amount: number) => string,
): string {
  return bracket.upperLimit === null
    ? `de ${format(bracket.lowerLimit)} en adelante`
    : `de ${format(bracket.lowerLimit)} a ${format(bracket.upperLimit)}`;
}

/**
 * Cómo salió el ISR de la tarifa, en frases: en qué renglón cae el subtotal y sus sumandos
 * (cuota fija + tasa × excedente). Sin cálculo del servidor no hay nada que explicar.
 */
export function isrCalculationLines(
  calculation: FreeReceiptIsrCalculation | null | undefined,
  format: (amount: number) => string,
): string[] {
  if (!calculation) return [];
  const { bracket } = calculation;
  if (!bracket) return ['Con este subtotal la tarifa mensual de asimilados no causa ISR.'];
  const range = isrBracketRangeText(bracket, format);
  const where =
    calculation.rule === 'above_top'
      ? `El subtotal rebasa el último renglón de la tarifa mensual de asimilados; se aplica ese renglón (${range}).`
      : calculation.rule === 'floor'
        ? `La tarifa mensual de asimilados no tiene un renglón para este importe; se aplica el inmediato inferior (${range}).`
        : `El subtotal de ${format(calculation.subtotal)} cae en el renglón ${range} de la tarifa mensual de asimilados.`;
  const rate = percentText(bracket.marginalRate);
  const formula =
    bracket.fixedQuota > 0
      ? `ISR = cuota fija ${format(bracket.fixedQuota)} + ${rate} del excedente de ${format(calculation.excess)} (${format(calculation.marginalTax)}) = ${format(calculation.isr)}.`
      : `ISR = ${rate} del excedente de ${format(calculation.excess)} = ${format(calculation.isr)} (este renglón no tiene cuota fija).`;
  return [where, formula];
}

export interface ReceiptMath {
  subtotal: number;
  /** El ISR con el que quedaría el recibo. */
  isr: number;
  /** subtotal − isr */
  total: number;
  isrSource: FreeReceiptIsrMode;
  /** ISR de la tarifa para ESE subtotal; null si el servidor aún no lo contesta. */
  calculatedIsr: number | null;
  /** Solo con ISR capturado: capturado − el de la tarifa (positivo = se retuvo de más). */
  difference: number | null;
}

/**
 * Los tres números del recibo que se está capturando. null mientras falte el subtotal o el ISR
 * (capturado sin escribir, o calculado que el servidor todavía no contesta). El cálculo del servidor
 * solo se toma si es del MISMO subtotal: mientras se teclea no se muestra el ISR de otro importe.
 */
export function receiptMath(input: {
  subtotal: number | null;
  isrMode: FreeReceiptIsrMode;
  capturedIsr: number | null;
  calculation: FreeReceiptIsrCalculation | null | undefined;
}): ReceiptMath | null {
  const { subtotal, isrMode, capturedIsr, calculation } = input;
  if (subtotal === null || !(subtotal > 0)) return null;
  const calculatedIsr = calculation && Math.abs(num(calculation.subtotal) - subtotal) < 0.005 ? round2(num(calculation.isr)) : null;
  const isr = isrMode === 'captured' ? capturedIsr : calculatedIsr;
  if (isr === null) return null;
  return {
    subtotal: round2(subtotal),
    isr: round2(isr),
    total: round2(subtotal - isr),
    isrSource: isrMode === 'captured' ? 'captured' : 'calculated',
    calculatedIsr,
    difference: isrMode === 'captured' && calculatedIsr !== null ? round2(isr - calculatedIsr) : null,
  };
}

/** La resta del total, en una línea: «Total = subtotal $10,000.00 − ISR $729.02 = $9,270.98.» */
export function receiptTotalLine(math: Pick<ReceiptMath, 'subtotal' | 'isr' | 'total'>, format: (amount: number) => string): string {
  return `Total = subtotal ${format(math.subtotal)} − ISR ${format(math.isr)} = ${format(math.total)}.`;
}

/** Con ISR capturado: cómo queda frente al de la tarifa. null si no aplica o aún no se conoce el de la tarifa. */
export function capturedIsrComparison(math: Pick<ReceiptMath, 'isrSource' | 'calculatedIsr' | 'difference'>, format: (amount: number) => string): string | null {
  if (math.isrSource !== 'captured' || math.calculatedIsr === null || math.difference === null) return null;
  if (Math.abs(math.difference) < 0.01) return `Es igual al que calcula el sistema (${format(math.calculatedIsr)}).`;
  return `El sistema calcularía ${format(math.calculatedIsr)}: capturaste ${format(Math.abs(math.difference))} ${math.difference > 0 ? 'más' : 'menos'}.`;
}
