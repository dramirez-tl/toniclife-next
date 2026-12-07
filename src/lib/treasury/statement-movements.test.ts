import { describe, expect, it } from 'vitest';
import type {
  DistributorStatement,
  StatementCommission,
  StatementFreeReceipt,
  StatementKitBonusGroup,
  StatementManualEntry,
} from '@/types/distributor-statement';
import {
  COVERS_VISIBLE,
  EMPTY_COVER_SELECTION,
  EMPTY_ENTRY_DRAFT,
  EMPTY_FREE_RECEIPT_DRAFT,
  FREE_RECEIPTS_OFF_TEXT,
  MIGRATION_PENDING_TEXT,
  NO_MANUAL_FIELDS,
  READ_ONLY_TEXT,
  coverableCommissions,
  coverableDebts,
  coverableKitGroups,
  coveredReceiptView,
  defaultFreeReceiptDescription,
  draftSubtotal,
  entryAmountView,
  entryCanRevert,
  entryDraftErrors,
  entryEffectText,
  entryInputFromDraft,
  entryState,
  freeReceiptActions,
  freeReceiptAnchorId,
  freeReceiptDraftErrors,
  freeReceiptDraftKey,
  freeReceiptFilename,
  freeReceiptInputFromDraft,
  freeReceiptRowState,
  freeReceiptStatusView,
  hasDraftErrors,
  isrModeView,
  ledgerTotalsNote,
  parseMoneyInput,
  parseMoneyInputAllowZero,
  pendingTotalView,
  periodDateRange,
  periodOptions,
  previewBlockReason,
  previewPayrollNote,
  proposeFreeReceiptDraft,
  revertReasonError,
  selectedKitItemIds,
  selectionConcept,
  selectionCount,
  selectionDateRange,
  selectionDebtTotal,
  selectionPeriodId,
  selectionSubtotal,
  shortDateEs,
  sortFreeReceipts,
  splitCovers,
  stampOutcome,
  statementAbilities,
  statementWriteErrorText,
  type CoverSelection,
  type EntryDraft,
  type FreeReceiptDraft,
} from '@/lib/treasury/statement-movements';

const TODAY = '2026-12-07';

const commission = (over: Partial<StatementCommission> = {}): StatementCommission => ({
  commissionId: 'c-oct',
  periodId: 'p74',
  periodNumber: 74,
  periodName: 'OCTUBRE 2026',
  periodClosed: true,
  commissionType: 'mlm',
  taxRegime: 'ASIMILADOS',
  currencyCode: 'MXN',
  subtotal: 2310,
  isr: 109.98,
  iva: 0,
  ivaWithholding: 0,
  resico: 0,
  net: 2200.02,
  status: 'calculated',
  bucket: 'pending',
  source: 'v2',
  paidAt: null,
  paidReference: null,
  paymentMethod: null,
  paidAmount: null,
  payoutCurrencyCode: null,
  payoutAmount: null,
  companyWithheld: 0,
  receiptPayment: null,
  receipt: null,
  freeReceiptId: null,
  ...over,
});

const group = (over: Partial<StatementKitBonusGroup> = {}): StatementKitBonusGroup => ({
  key: 'pending|s|MXN|ASIMILADOS|2026-11-16',
  weekStart: '2026-11-16',
  weekEnd: '2026-11-22',
  status: 'pending',
  holdReason: null,
  currencyCode: 'MXN',
  regime: 'ASIMILADOS',
  bonuses: 2,
  subtotal: 2000,
  isr: 90.17,
  iva: 0,
  ivaWithholding: 0,
  resico: 0,
  net: 1909.83,
  paidAt: null,
  paymentReference: null,
  paymentIds: [],
  receipt: null,
  items: [
    { itemId: 'i-1', buyerNumber: '900201', kitCode: 'KPM06', kitType: 'premium', purchaseDate: '2026-11-17', documentNumber: '414-1', subtotal: 1000, net: 954.91 },
    { itemId: 'i-2', buyerNumber: '900202', kitCode: 'KPM06', kitType: 'premium', purchaseDate: '2026-11-21', documentNumber: '414-2', subtotal: 1000, net: 954.92 },
  ],
  freeReceiptId: null,
  ...over,
});

const entry = (over: Partial<StatementManualEntry> = {}): StatementManualEntry => ({
  entryId: 'e-1',
  entryType: 'debt',
  concept: 'commission',
  periodId: null,
  periodName: null,
  entryDate: '2026-09-30',
  currencyCode: 'MXN',
  amount: 1500,
  reference: null,
  notes: 'Saldo pendiente de julio',
  createdAt: '2026-12-07T18:00:00.000Z',
  createdByName: 'Tesorería de ejemplo',
  revertedAt: null,
  revertReason: null,
  revertedByName: null,
  freeReceiptId: null,
  ...over,
});

const statement = (over: Partial<DistributorStatement> = {}): DistributorStatement => ({
  customer: { id: 'cu', customerNumber: '900100', countryCode: 'MX', currencyCode: 'MXN', commissionRegime: 'ASIMILADOS', payrollReady: true, payrollMissing: [] },
  generatedAt: '2026-12-07T18:00:00.000Z',
  bonusRange: { from: '2025-12-07', to: '2026-12-07' },
  totals: [],
  commissions: [commission(), commission({ commissionId: 'c-nov', periodId: 'p75', periodNumber: 75, periodName: 'NOVIEMBRE 2026', subtotal: 4078.6 })],
  kitBonuses: [group(), group({ key: 'pending|s|MXN|ASIMILADOS|2026-11-23', weekStart: '2026-11-23', weekEnd: '2026-11-29', bonuses: 1, subtotal: 1000, items: [{ itemId: 'i-3', buyerNumber: '900203', kitCode: 'KPM06', kitType: 'premium', purchaseDate: '2026-11-24', documentNumber: '211-1', subtotal: 1000, net: 973.83 }] })],
  cedeaBonuses: [],
  manualEntries: [entry(), entry({ entryId: 'e-2', amount: 800 })],
  freeReceipts: [],
  capabilities: { canWrite: true, freeReceiptsEnabled: true, migrationPending: false },
  ...over,
});

const receipt = (over: Partial<StatementFreeReceipt> = {}): StatementFreeReceipt => ({
  receiptId: 'r-1',
  concept: 'kit_bonus',
  description: 'Bono de inscripción del 12 oct 2026 al 29 nov 2026',
  periodId: null,
  periodName: null,
  periodStart: '2026-10-12',
  periodEnd: '2026-11-29',
  currencyCode: 'MXN',
  subtotal: 10000,
  isr: 729.02,
  total: 9270.98,
  isrMode: 'captured',
  calculatedIsr: 729.02,
  paidAt: '2026-12-04',
  reference: 'SPEI 041226',
  notes: 'Depósito único de tres semanas',
  createdAt: '2026-12-07T18:10:00.000Z',
  createdByName: 'Tesorería de ejemplo',
  revertedAt: null,
  revertReason: null,
  revertedByName: null,
  receipt: null,
  covers: [],
  ...over,
});

const money = (n: number) => `$${n.toFixed(2)}`;

describe('Estado de cuenta: qué deja hacer la sesión', () => {
  it('un servidor anterior (sin capabilities) no muestra las etapas 2 y 3', () => {
    const a = statementAbilities(undefined);
    expect(a.available).toBe(false);
    expect(a.canWriteEntries).toBe(false);
    expect(a.canOpenFreeReceipt).toBe(false);
  });

  it('todo encendido: se captura, se registra y se timbra', () => {
    const a = statementAbilities({ canWrite: true, freeReceiptsEnabled: true, migrationPending: false });
    expect(a).toMatchObject({ available: true, canWriteEntries: true, canOpenFreeReceipt: true, canRegisterFreeReceipt: true, canStampFreeReceipt: true, canRevertFreeReceipt: true, notice: null, freeReceiptNotice: null });
  });

  it('timbrado libre apagado: se capturan movimientos y se ve la vista previa, pero no se registra ni se timbra', () => {
    const a = statementAbilities({ canWrite: true, freeReceiptsEnabled: false, migrationPending: false });
    expect(a.canWriteEntries).toBe(true);
    expect(a.canOpenFreeReceipt).toBe(true);
    expect(a.canRegisterFreeReceipt).toBe(false);
    expect(a.canStampFreeReceipt).toBe(false);
    expect(a.canRevertFreeReceipt).toBe(true); // revertir sí se puede con el timbrado apagado
    expect(a.freeReceiptNotice).toBe(FREE_RECEIPTS_OFF_TEXT);
    expect(a.notice).toBeNull();
  });

  it('falta la migración: nada se escribe y se explica', () => {
    const a = statementAbilities({ canWrite: true, freeReceiptsEnabled: true, migrationPending: true });
    expect(a.migrationPending).toBe(true);
    expect(a.canWriteEntries).toBe(false);
    expect(a.canOpenFreeReceipt).toBe(false);
    expect(a.canStampFreeReceipt).toBe(false);
    expect(a.canRevertFreeReceipt).toBe(false);
    expect(a.notice).toBe(MIGRATION_PENDING_TEXT);
  });

  it('sesión sin permiso de captura: solo consulta', () => {
    const a = statementAbilities({ canWrite: false, freeReceiptsEnabled: true, migrationPending: false });
    expect(a.canWriteEntries).toBe(false);
    expect(a.canOpenFreeReceipt).toBe(false);
    expect(a.notice).toBe(READ_ONLY_TEXT);
  });

  it('los errores de «función apagada» usan el texto de la pantalla; los demás, el del servidor', () => {
    expect(statementWriteErrorText('MIGRATION_PENDING', 'x')).toBe(MIGRATION_PENDING_TEXT);
    expect(statementWriteErrorText('FREE_RECEIPTS_DISABLED', 'x')).toBe(FREE_RECEIPTS_OFF_TEXT);
    expect(statementWriteErrorText('ENTRY_DATE_FUTURE', 'La fecha no puede ser posterior a hoy.')).toBe('La fecha no puede ser posterior a hoy.');
    expect(statementWriteErrorText(null, 'No se pudo guardar')).toBe('No se pudo guardar');
  });
});

describe('Movimientos manuales', () => {
  it('el signo lo da el tipo: adeudo y ajuste a favor suman a «Por pagar»; pago y ajuste en contra restan', () => {
    expect(entryAmountView('debt')).toMatchObject({ sign: '+', tone: 'up' });
    expect(entryAmountView('adjustment_credit')).toMatchObject({ sign: '+', tone: 'up' });
    expect(entryAmountView('adjustment_debit')).toMatchObject({ sign: '−', tone: 'down' });
    expect(entryAmountView('payment')).toMatchObject({ sign: '−', tone: 'down' });
    expect(entryAmountView('payment').effect).toMatch(/Pagado/);
  });

  it('efecto en los totales: un adeudo cubierto ya no está pendiente y uno revertido no hace nada', () => {
    expect(entryEffectText(entry())).toBe('Suma a «Por pagar»');
    expect(entryEffectText(entry({ entryType: 'payment' }))).toBe('Suma a «Pagado» y resta de «Por pagar»');
    expect(entryEffectText(entry({ entryType: 'adjustment_debit' }))).toBe('Resta de «Por pagar»');
    expect(entryEffectText(entry({ freeReceiptId: 'r-1' }))).toBe('Ya no cuenta en «Por pagar»');
    expect(entryEffectText(entry({ revertedAt: '2026-12-07T19:00:00.000Z' }))).toBeNull();
  });

  it('estado: vivo, cubierto por un recibo libre o revertido', () => {
    expect(entryState(entry())).toBe('live');
    expect(entryState(entry({ freeReceiptId: 'r-1' }))).toBe('covered');
    expect(entryState(entry({ revertedAt: '2026-12-07T19:00:00.000Z', freeReceiptId: 'r-1' }))).toBe('reverted');
  });

  it('solo se revierte un movimiento vivo y sin recibo libre, y solo quien puede capturar', () => {
    const can = { canWriteEntries: true };
    expect(entryCanRevert(entry(), can)).toBe(true);
    expect(entryCanRevert(entry({ freeReceiptId: 'r-1' }), can)).toBe(false);
    expect(entryCanRevert(entry({ revertedAt: '2026-12-07T19:00:00.000Z' }), can)).toBe(false);
    expect(entryCanRevert(entry(), { canWriteEntries: false })).toBe(false);
  });

  it('importes: mayor que cero y con dos decimales como máximo', () => {
    expect(parseMoneyInput('1,234.50')).toBe(1234.5);
    expect(parseMoneyInput('$ 10000')).toBe(10000);
    expect(parseMoneyInput('0')).toBeNull();
    expect(parseMoneyInput('12.345')).toBeNull();
    expect(parseMoneyInput('-5')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInputAllowZero('0')).toBe(0);
    expect(parseMoneyInputAllowZero('729.02')).toBe(729.02);
    expect(parseMoneyInputAllowZero('-1')).toBeNull();
  });

  it('formulario vacío: dice todo lo que falta', () => {
    const errors = entryDraftErrors(EMPTY_ENTRY_DRAFT, { today: TODAY });
    expect(Object.keys(errors).sort()).toEqual(['amount', 'concept', 'entryDate', 'entryType', 'notes']);
    expect(hasDraftErrors(errors)).toBe(true);
  });

  it('formulario completo: sin errores y con el cuerpo que espera el servidor', () => {
    const draft: EntryDraft = { entryType: 'payment', concept: 'kit_bonus', periodId: '', entryDate: '2026-11-06', amount: '1,909.83', reference: ' SPEI 061126 ', notes: '  Pagado por transferencia fuera del sistema  ' };
    expect(hasDraftErrors(entryDraftErrors(draft, { today: TODAY }))).toBe(false);
    expect(entryInputFromDraft(draft)).toEqual({ entryType: 'payment', concept: 'kit_bonus', entryDate: '2026-11-06', amount: 1909.83, reference: 'SPEI 061126', notes: 'Pagado por transferencia fuera del sistema' });
    expect(entryInputFromDraft({ ...draft, periodId: 'p74', reference: '' })).toMatchObject({ periodId: 'p74' });
    expect(entryInputFromDraft({ ...draft, reference: '' })).not.toHaveProperty('reference');
  });

  it('fecha futura, motivo corto y referencia larga se avisan antes de enviar', () => {
    const base: EntryDraft = { entryType: 'debt', concept: 'other', periodId: '', entryDate: '2026-12-08', amount: '10', reference: 'x'.repeat(101), notes: 'abc' };
    const errors = entryDraftErrors(base, { today: TODAY });
    expect(errors.entryDate).toMatch(/posterior a hoy/);
    expect(errors.notes).toMatch(/al menos 5/);
    expect(errors.reference).toMatch(/100/);
    expect(entryDraftErrors({ ...base, entryDate: '2026-02-30' }, { today: TODAY }).entryDate).toBe('Elige la fecha.');
    expect(entryDraftErrors({ ...base, notes: 'x'.repeat(501) }, { today: TODAY }).notes).toMatch(/Máximo 500/);
  });

  it('el motivo de una reversión es obligatorio (de 5 a 300 caracteres)', () => {
    expect(revertReasonError('')).toMatch(/Escribe/);
    expect(revertReasonError('mal')).toMatch(/al menos 5/);
    expect(revertReasonError('Se capturó dos veces')).toBeNull();
    expect(revertReasonError('x'.repeat(301))).toMatch(/Máximo 300/);
  });
});

describe('Recibo libre: qué puede cubrir', () => {
  it('comisiones: solo de periodo cerrado, sin pagar, asimilados en pesos, sin depósito ni recibo libre', () => {
    const s = statement({
      commissions: [
        commission(),
        commission({ commissionId: 'est', bucket: 'estimate' }),
        commission({ commissionId: 'paid', bucket: 'paid', status: 'paid' }),
        commission({ commissionId: 'resico', taxRegime: 'RESICO' }),
        commission({ commissionId: 'usd', currencyCode: 'USD' }),
        commission({ commissionId: 'dep', receiptPayment: { paymentId: 'x', paidAt: '2026-12-04', reference: null, subtotal: 1, isr: 0, total: 1 } }),
        commission({ commissionId: 'libre', freeReceiptId: 'r-1' }),
        commission({ commissionId: 'cero', subtotal: 0 }),
      ],
    });
    expect(coverableCommissions(s).map((c) => c.commissionId)).toEqual(['c-oct']);
  });

  it('bonos: semanas pendientes de asimilados en pesos, con inscritos y sin recibo libre', () => {
    const s = statement({
      kitBonuses: [
        group(),
        group({ key: 'held', status: 'held' }),
        group({ key: 'paid', status: 'paid' }),
        group({ key: 'usd', currencyCode: 'USD' }),
        group({ key: 'libre', freeReceiptId: 'r-1' }),
        group({ key: 'sin', items: [] }),
      ],
    });
    expect(coverableKitGroups(s).map((g) => g.key)).toEqual(['pending|s|MXN|ASIMILADOS|2026-11-16']);
  });

  it('adeudos: vivos, en pesos y sin otro recibo libre; los demás movimientos no se cubren', () => {
    const s = statement({
      manualEntries: [
        entry(),
        entry({ entryId: 'pago', entryType: 'payment' }),
        entry({ entryId: 'rev', revertedAt: '2026-12-07T19:00:00.000Z' }),
        entry({ entryId: 'cub', freeReceiptId: 'r-1' }),
        entry({ entryId: 'usd', currencyCode: 'USD' }),
      ],
    });
    expect(coverableDebts(s).map((e) => e.entryId)).toEqual(['e-1']);
  });

  it('cubriendo partidas del sistema, el subtotal es la suma de sus subtotales', () => {
    const s = statement();
    const selection: CoverSelection = { mode: 'system', commissionIds: ['c-oct'], kitGroupKeys: ['pending|s|MXN|ASIMILADOS|2026-11-16', 'pending|s|MXN|ASIMILADOS|2026-11-23'], entryIds: ['e-1'] };
    expect(selectionSubtotal(s, selection)).toBe(5310); // 2,310 + 2,000 + 1,000 (los adeudos no cuentan en este modo)
    expect(selectionCount(s, selection)).toBe(3);
    expect(selectedKitItemIds(s, selection)).toEqual(['i-1', 'i-2', 'i-3']);
    expect(selectionDateRange(s, selection)).toEqual({ from: '2026-11-16', to: '2026-11-29' });
    expect(selectionConcept(s, selection)).toBe('other');
    expect(selectionConcept(s, { ...selection, commissionIds: [] })).toBe('kit_bonus');
    expect(selectionConcept(s, { ...selection, kitGroupKeys: [] })).toBe('commission');
    expect(selectionDebtTotal(s, selection)).toBeNull();
  });

  it('cubriendo adeudos, el subtotal se captura y la suma de adeudos es solo referencia', () => {
    const s = statement();
    const selection: CoverSelection = { mode: 'debts', commissionIds: ['c-oct'], kitGroupKeys: [], entryIds: ['e-1', 'e-2'] };
    expect(selectionSubtotal(s, selection)).toBeNull();
    expect(selectionDebtTotal(s, selection)).toBe(2300);
    expect(selectionCount(s, selection)).toBe(2);
    expect(selectedKitItemIds(s, selection)).toEqual([]);
  });

  it('lo elegido que ya no se puede cubrir se ignora (el estado de cuenta cambió)', () => {
    const s = statement({ commissions: [commission({ freeReceiptId: 'r-9' })] });
    const selection: CoverSelection = { mode: 'system', commissionIds: ['c-oct'], kitGroupKeys: [], entryIds: [] };
    expect(selectionCount(s, selection)).toBe(0);
    expect(selectionSubtotal(s, selection)).toBeNull();
  });

  it('sin cubrir nada no hay subtotal propuesto ni fechas', () => {
    const s = statement();
    expect(selectionSubtotal(s, EMPTY_COVER_SELECTION)).toBeNull();
    expect(selectionDateRange(s, EMPTY_COVER_SELECTION)).toBeNull();
    expect(selectionConcept(s, EMPTY_COVER_SELECTION)).toBeNull();
  });
});

describe('Recibo libre: formulario', () => {
  const draft = (over: Partial<FreeReceiptDraft> = {}): FreeReceiptDraft => ({
    ...EMPTY_FREE_RECEIPT_DRAFT,
    concept: 'kit_bonus',
    description: 'Bono de inscripción del 16 nov 2026 al 29 nov 2026',
    periodStart: '2026-11-16',
    periodEnd: '2026-11-29',
    paidAt: '2026-12-04',
    reference: 'SPEI 041226',
    notes: 'Depósito único de dos semanas',
    ...over,
  });
  const system: CoverSelection = { mode: 'system', commissionIds: [], kitGroupKeys: ['pending|s|MXN|ASIMILADOS|2026-11-16', 'pending|s|MXN|ASIMILADOS|2026-11-23'], entryIds: [] };

  it('la descripción propuesta dice el concepto y las fechas, y nunca pasa de 100 caracteres', () => {
    expect(defaultFreeReceiptDescription('kit_bonus', '2026-10-12', '2026-11-29')).toBe('Bono de inscripción del 12 oct 2026 al 29 nov 2026');
    expect(defaultFreeReceiptDescription('commission', '2026-10-01', '2026-10-01')).toBe('Comisión del 1 oct 2026');
    expect(defaultFreeReceiptDescription('other', '2026-10-01', '2026-10-31')).toBe('Pago del 1 oct 2026 al 31 oct 2026');
    expect(defaultFreeReceiptDescription('rank_bonus', '', '')).toBe('Bono de rango');
    expect(defaultFreeReceiptDescription('cedea_bonus', '2026-10-01', '2026-10-31').length).toBeLessThanOrEqual(100);
    expect(shortDateEs('2026-02-30')).toBe('');
  });

  it('cubriendo bonos: sin capturar subtotal, queda listo y manda las líneas de kit y el rango de bonos', () => {
    const s = statement();
    expect(hasDraftErrors(freeReceiptDraftErrors(draft(), s, system, { today: TODAY }))).toBe(false);
    expect(draftSubtotal(draft(), s, system)).toBe(3000);
    expect(freeReceiptInputFromDraft(draft(), s, system)).toEqual({
      concept: 'kit_bonus',
      description: 'Bono de inscripción del 16 nov 2026 al 29 nov 2026',
      periodStart: '2026-11-16',
      periodEnd: '2026-11-29',
      subtotal: 3000,
      isrMode: 'calculated',
      paidAt: '2026-12-04',
      reference: 'SPEI 041226',
      notes: 'Depósito único de dos semanas',
      covers: { kitBonusItemIds: ['i-1', 'i-2', 'i-3'] },
      bonusFrom: '2025-12-07',
      bonusTo: '2026-12-07',
    });
  });

  it('ISR capturado: viaja el ISR; debe ser menor que el subtotal', () => {
    const s = statement();
    const captured = draft({ isrMode: 'captured', isr: '154.17' });
    expect(freeReceiptInputFromDraft(captured, s, system)).toMatchObject({ isrMode: 'captured', isr: 154.17 });
    expect(freeReceiptDraftErrors(draft({ isrMode: 'captured', isr: '' }), s, system, { today: TODAY }).isr).toMatch(/Captura el ISR/);
    expect(freeReceiptDraftErrors(draft({ isrMode: 'captured', isr: '3000' }), s, system, { today: TODAY }).isr).toMatch(/menor que el subtotal/);
    expect(freeReceiptDraftErrors(draft({ isrMode: 'captured', isr: '0' }), s, system, { today: TODAY }).isr).toBeUndefined();
    // Calculado: no se manda ISR aunque haya quedado algo escrito.
    expect(freeReceiptInputFromDraft(draft({ isr: '99' }), s, system)).not.toHaveProperty('isr');
  });

  it('sin cubrir nada: el subtotal se captura y no viajan covers ni rango de bonos', () => {
    const s = statement();
    const free = draft({ concept: 'rank_bonus', subtotal: '10,000' });
    expect(hasDraftErrors(freeReceiptDraftErrors(free, s, EMPTY_COVER_SELECTION, { today: TODAY }))).toBe(false);
    const input = freeReceiptInputFromDraft(free, s, EMPTY_COVER_SELECTION);
    expect(input.subtotal).toBe(10000);
    expect(input).not.toHaveProperty('covers');
    expect(input).not.toHaveProperty('bonusFrom');
    expect(freeReceiptDraftErrors(draft({ subtotal: '' }), s, EMPTY_COVER_SELECTION, { today: TODAY }).subtotal).toMatch(/mayor que cero/);
  });

  it('cubriendo adeudos: viajan los adeudos y el subtotal capturado', () => {
    const s = statement();
    const debts: CoverSelection = { mode: 'debts', commissionIds: [], kitGroupKeys: [], entryIds: ['e-1', 'e-2'] };
    const input = freeReceiptInputFromDraft(draft({ concept: 'commission', subtotal: '2500' }), s, debts);
    expect(input.covers).toEqual({ entryIds: ['e-1', 'e-2'] });
    expect(input.subtotal).toBe(2500);
    expect(input).not.toHaveProperty('bonusFrom');
  });

  it('eligió cubrir pero no marcó nada: se avisa', () => {
    const s = statement();
    expect(freeReceiptDraftErrors(draft(), s, { ...system, kitGroupKeys: [] }, { today: TODAY }).covers).toMatch(/al menos una comisión/);
    expect(freeReceiptDraftErrors(draft({ subtotal: '10' }), s, { mode: 'debts', commissionIds: [], kitGroupKeys: [], entryIds: [] }, { today: TODAY }).covers).toMatch(/al menos un adeudo/);
  });

  it('fechas: periodo al derecho, de 366 días como máximo, y depósito ni futuro ni anterior al periodo', () => {
    const s = statement();
    const ctx = { today: TODAY };
    expect(freeReceiptDraftErrors(draft({ periodStart: '2026-11-30', periodEnd: '2026-11-16' }), s, system, ctx).periodEnd).toMatch(/anterior al primer día/);
    expect(freeReceiptDraftErrors(draft({ periodStart: '2025-11-01', periodEnd: '2026-11-29' }), s, system, ctx).periodEnd).toMatch(/366 días/);
    expect(freeReceiptDraftErrors(draft({ periodStart: '2025-11-30', periodEnd: '2026-11-30' }), s, system, ctx).periodEnd).toBeUndefined(); // 366 días justos
    expect(freeReceiptDraftErrors(draft({ paidAt: '2026-12-08' }), s, system, ctx).paidAt).toMatch(/posterior a hoy/);
    expect(freeReceiptDraftErrors(draft({ paidAt: '2026-11-10' }), s, system, ctx).paidAt).toMatch(/anterior al primer día/);
    expect(freeReceiptDraftErrors(draft({ paidAt: '' }), s, system, ctx).paidAt).toMatch(/Elige la fecha/);
  });

  it('descripción y motivo obligatorios, con sus topes', () => {
    const s = statement();
    const ctx = { today: TODAY };
    expect(freeReceiptDraftErrors(draft({ description: 'abc' }), s, system, ctx).description).toMatch(/al menos 5/);
    expect(freeReceiptDraftErrors(draft({ description: 'x'.repeat(101) }), s, system, ctx).description).toMatch(/Máximo 100/);
    expect(freeReceiptDraftErrors(draft({ notes: '' }), s, system, ctx).notes).toMatch(/Escribe el motivo/);
    expect(freeReceiptDraftErrors(draft({ concept: '' }), s, system, ctx).concept).toMatch(/Elige/);
  });

  it('la huella cambia con cualquier dato que afecte al recibo, y no con espacios', () => {
    const base = freeReceiptDraftKey(draft(), system);
    expect(freeReceiptDraftKey(draft({ notes: '  Depósito único de dos semanas ' }), system)).toBe(base);
    expect(freeReceiptDraftKey(draft({ paidAt: '2026-12-05' }), system)).not.toBe(base);
    expect(freeReceiptDraftKey(draft({ isrMode: 'captured', isr: '10' }), system)).not.toBe(base);
    expect(freeReceiptDraftKey(draft(), { ...system, kitGroupKeys: [system.kitGroupKeys[0]] })).not.toBe(base);
    // Cubriendo partidas del sistema el subtotal capturado no cuenta (no se usa).
    expect(freeReceiptDraftKey(draft({ subtotal: '999' }), system)).toBe(base);
    // El ISR escrito no cuenta mientras el modo sea «calculado».
    expect(freeReceiptDraftKey(draft({ isr: '5' }), system)).toBe(base);
  });
});

describe('Recibo libre: lectura y acciones', () => {
  const on = { canStampFreeReceipt: true, canRevertFreeReceipt: true, freeReceiptNotice: null };
  const off = { canStampFreeReceipt: false, canRevertFreeReceipt: true, freeReceiptNotice: FREE_RECEIPTS_OFF_TEXT };
  const cfdi = (status: string, uuid: string | null = null) => ({ invoiceId: 'inv', kind: 'payroll' as const, status, uuid, stampedAt: null, error: null });

  it('en qué va: por timbrar, timbrando, timbrado, rechazado, cancelado o revertido', () => {
    expect(freeReceiptRowState(receipt())).toBe('to_stamp');
    expect(freeReceiptRowState(receipt({ receipt: cfdi('in_progress') }))).toBe('in_progress');
    expect(freeReceiptRowState(receipt({ receipt: cfdi('stamped', 'A1B2') }))).toBe('stamped');
    expect(freeReceiptRowState(receipt({ receipt: cfdi('error') }))).toBe('rejected');
    expect(freeReceiptRowState(receipt({ receipt: cfdi('cancelled') }))).toBe('cancelled');
    expect(freeReceiptRowState(receipt({ receipt: cfdi('cancel_pending') }))).toBe('cancel_pending');
    expect(freeReceiptRowState(receipt({ receipt: cfdi('algo-nuevo') }))).toBe('in_progress');
    expect(freeReceiptRowState(receipt({ revertedAt: '2026-12-07T19:00:00.000Z', receipt: cfdi('stamped', 'A1') }))).toBe('reverted');
  });

  it('por timbrar: se timbra y se revierte; nada que descargar', () => {
    expect(freeReceiptActions(receipt(), on)).toMatchObject({ canStamp: true, stampLabel: 'Timbrar', canDownload: false, canRevert: true, revertBlockedReason: null });
  });

  it('timbrado: se descarga; no se vuelve a timbrar ni se revierte (primero se cancela el recibo)', () => {
    const a = freeReceiptActions(receipt({ receipt: cfdi('stamped', 'A1B2C3D4') }), on);
    expect(a).toMatchObject({ canStamp: false, canDownload: true, canRevert: false });
    expect(a.revertBlockedReason).toMatch(/cancelar ese recibo/);
  });

  it('rechazado o cancelado: se puede volver a timbrar o revertir', () => {
    expect(freeReceiptActions(receipt({ receipt: cfdi('error') }), on)).toMatchObject({ canStamp: true, stampLabel: 'Volver a timbrar', canRevert: true });
    expect(freeReceiptActions(receipt({ receipt: cfdi('cancelled') }), on)).toMatchObject({ canStamp: true, stampLabel: 'Volver a timbrar', canRevert: true });
  });

  it('timbrando: ni timbrar ni revertir hasta que termine', () => {
    const a = freeReceiptActions(receipt({ receipt: cfdi('in_progress') }), on);
    expect(a).toMatchObject({ canStamp: false, canDownload: false, canRevert: false });
    expect(a.revertBlockedReason).toMatch(/en proceso/);
  });

  it('timbrado libre apagado: no se timbra (y se dice por qué), pero sí se revierte', () => {
    const a = freeReceiptActions(receipt(), off);
    expect(a.canStamp).toBe(false);
    expect(a.stampBlockedReason).toBe(FREE_RECEIPTS_OFF_TEXT);
    expect(a.canRevert).toBe(true);
  });

  it('revertido: sin acciones', () => {
    expect(freeReceiptActions(receipt({ revertedAt: '2026-12-07T19:00:00.000Z' }), on)).toMatchObject({ canStamp: false, canDownload: false, canRevert: false, revertBlockedReason: null, stampBlockedReason: null });
  });

  it('de dónde salió el ISR y cuánto difiere del que calcula el sistema', () => {
    expect(isrModeView({ isrMode: 'calculated', isr: 526.51, calculatedIsr: 526.51 }, money)).toEqual({ label: 'Lo calculó el sistema', detail: null });
    expect(isrModeView({ isrMode: 'captured', isr: 729.02, calculatedIsr: 526.51 }, money)).toEqual({
      label: 'Capturado por Tesorería',
      detail: '$202.51 más que lo que calcula el sistema ($526.51).',
    });
    expect(isrModeView({ isrMode: 'captured', isr: 500, calculatedIsr: 526.51 }, money).detail).toMatch(/^\$26\.51 menos/);
    expect(isrModeView({ isrMode: 'captured', isr: 526.51, calculatedIsr: 526.51 }, money).detail).toMatch(/Igual/);
  });

  it('orden: vivos primero por depósito más reciente; revertidos al final', () => {
    const sorted = sortFreeReceipts([
      receipt({ receiptId: 'rev', revertedAt: '2026-12-07T19:00:00.000Z', paidAt: '2026-12-06' }),
      receipt({ receiptId: 'viejo', paidAt: '2026-11-06' }),
      receipt({ receiptId: 'nuevo', paidAt: '2026-12-04' }),
    ]);
    expect(sorted.map((r) => r.receiptId)).toEqual(['nuevo', 'viejo', 'rev']);
    expect(sortFreeReceipts(null)).toEqual([]);
  });

  it('la vista previa decide si se puede registrar', () => {
    const abilities = { canRegisterFreeReceipt: true, freeReceiptNotice: null, notice: null };
    expect(previewBlockReason(null, abilities)).toMatch(/vista previa/);
    expect(previewBlockReason({ enabled: true, canCreate: true, errors: [] }, abilities)).toBeNull();
    expect(previewBlockReason({ enabled: true, canCreate: false, errors: [{ code: 'X', message: 'm' }] }, abilities)).toMatch(/Corrige/);
    expect(previewBlockReason({ enabled: false, canCreate: false, errors: [] }, { canRegisterFreeReceipt: false, freeReceiptNotice: FREE_RECEIPTS_OFF_TEXT, notice: null })).toBe(FREE_RECEIPTS_OFF_TEXT);
    // El servidor dice que está apagado aunque la pantalla creyera lo contrario.
    expect(previewBlockReason({ enabled: false, canCreate: false, errors: [] }, abilities)).toBe(FREE_RECEIPTS_OFF_TEXT);
    expect(previewBlockReason({ enabled: true, canCreate: false, errors: [] }, abilities)).toMatch(/no permite registrar/);
  });

  it('resultado de pedir el timbre: timbrado, en proceso o rechazado (aunque el servidor conteste 200)', () => {
    expect(stampOutcome({ status: 'stamped', uuid: 'E1F2A3B4-5C6D-4E7F-8A9B-0C1D2E3F4A5B', error: null })).toEqual({ kind: 'stamped', message: 'Recibo timbrado: E1F2A3B4…' });
    expect(stampOutcome({ status: 'stamping', uuid: null, error: null })).toMatchObject({ kind: 'in_progress' });
    expect(stampOutcome({ status: 'pending', uuid: null, error: null }).message).toMatch(/Actualiza en un momento/);
    // Rechazo conocido del SAT: se dice qué dato corregir.
    const known = stampOutcome({ status: 'error', uuid: null, error: 'CFDI40145 - El campo Nombre del receptor, debe pertenecer al nombre asociado al RFC' });
    expect(known.kind).toBe('rejected');
    expect(known.message).toMatch(/Nombre en el recibo/);
    // Rechazo que no se reconoce: el mensaje tal cual; sin mensaje, uno genérico.
    expect(stampOutcome({ status: 'error', uuid: null, error: 'Timeout del proveedor' })).toEqual({ kind: 'rejected', message: 'Timeout del proveedor' });
    expect(stampOutcome({ status: 'error', uuid: null, error: null }).message).toMatch(/rechazó el recibo/);
    // Un error aunque el estatus diga otra cosa sigue siendo un rechazo.
    expect(stampOutcome({ status: 'pending', uuid: null, error: 'Sin conexión con el proveedor' }).kind).toBe('rejected');
  });

  it('nombre del archivo descargado', () => {
    expect(freeReceiptFilename('900100', '2026-12-04', 'pdf')).toBe('Recibo_libre_900100_2026-12-04.pdf');
    expect(freeReceiptFilename(null, null, 'xml')).toBe('Recibo_libre_distribuidor_sin-fecha.xml');
  });

  it('pastilla del estatus: por timbrar, la del comprobante, o revertido', () => {
    expect(freeReceiptStatusView(receipt())).toMatchObject({ tone: 'amber', text: 'Por timbrar' });
    expect(freeReceiptStatusView(receipt({ receipt: cfdi('stamped', 'A1B2C3D4-0000') }))).toMatchObject({ tone: 'green', text: 'Timbrado · A1B2C3D4' });
    expect(freeReceiptStatusView(receipt({ receipt: cfdi('in_progress') }))).toMatchObject({ tone: 'blue', text: 'En proceso' });
    expect(freeReceiptStatusView(receipt({ revertedAt: '2026-12-07T19:00:00.000Z', receipt: cfdi('stamped', 'A1') }))).toMatchObject({ tone: 'gray', text: 'Revertido' });
  });

  it('rechazo del SAT: si es uno conocido se dice qué dato corregir; si no, el mensaje tal cual', () => {
    const known = freeReceiptStatusView(
      receipt({ receipt: { ...cfdi('error'), error: 'CFDI40147 - El campo DomicilioFiscalReceptor del receptor, debe encontrarse en la lista de RFC inscritos' } }),
    );
    expect(known.tone).toBe('red');
    expect(known.detail).toMatch(/código postal/);
    const unknown = freeReceiptStatusView(receipt({ receipt: { ...cfdi('error'), error: 'Tiempo de espera agotado con el proveedor' } }));
    expect(unknown.detail).toBe('Tiempo de espera agotado con el proveedor');
  });
});

describe('Recibo libre: lo que el formulario propone solo', () => {
  const WEEK_1 = 'pending|s|MXN|ASIMILADOS|2026-11-16';
  const WEEK_2 = 'pending|s|MXN|ASIMILADOS|2026-11-23';
  const periods = periodOptions(
    [
      { id: 'p75', code: 'P75', name: 'NOVIEMBRE 2026', startDate: '2026-11-01T00:00:00.000Z', endDate: '2026-11-30T00:00:00.000Z' },
      { id: 'p74', code: 'P74', name: 'OCTUBRE 2026', startDate: '2026-09-26', endDate: '2026-10-31' },
    ],
    statement(),
  );
  const pick = (over: Partial<CoverSelection>): CoverSelection => ({ ...EMPTY_COVER_SELECTION, ...over });

  it('los periodos del selector son los del API, con sus fechas; los que falten salen de las comisiones', () => {
    expect(periods).toEqual([
      { id: 'p75', name: 'NOVIEMBRE 2026', startDate: '2026-11-01', endDate: '2026-11-30' },
      { id: 'p74', name: 'OCTUBRE 2026', startDate: '2026-09-26', endDate: '2026-10-31' },
    ]);
    // Sin lista del API: los periodos de sus comisiones, sin fechas (no se inventan).
    expect(periodOptions(undefined, statement())).toEqual([
      { id: 'p74', name: 'OCTUBRE 2026', startDate: null, endDate: null },
      { id: 'p75', name: 'NOVIEMBRE 2026', startDate: null, endDate: null },
    ]);
    expect(periodDateRange(periods, 'p74')).toEqual({ from: '2026-09-26', to: '2026-10-31' });
    expect(periodDateRange(periods, 'no-existe')).toBeNull();
    expect(periodDateRange(periodOptions(undefined, statement()), 'p74')).toBeNull();
  });

  it('una comisión: propone concepto, su periodo, las fechas de ese periodo y la descripción', () => {
    const s = statement();
    const next = proposeFreeReceiptDraft(EMPTY_FREE_RECEIPT_DRAFT, s, pick({ mode: 'system', commissionIds: ['c-oct'] }), NO_MANUAL_FIELDS, periods);
    expect(next).toMatchObject({
      concept: 'commission',
      periodId: 'p74',
      periodStart: '2026-09-26',
      periodEnd: '2026-10-31',
      description: 'Comisión del 26 sep 2026 al 31 oct 2026',
    });
  });

  it('comisiones de dos periodos: no hay un periodo que proponer', () => {
    const s = statement();
    const selection = pick({ mode: 'system', commissionIds: ['c-oct', 'c-nov'] });
    expect(selectionPeriodId(s, selection)).toBeNull();
    expect(proposeFreeReceiptDraft(EMPTY_FREE_RECEIPT_DRAFT, s, selection, NO_MANUAL_FIELDS, periods)).toMatchObject({
      concept: 'commission',
      periodId: '',
      periodStart: '',
      periodEnd: '',
      description: 'Comisión',
    });
  });

  it('semanas de bono: las fechas son las de las semanas elegidas y no se propone periodo', () => {
    const s = statement();
    const next = proposeFreeReceiptDraft(EMPTY_FREE_RECEIPT_DRAFT, s, pick({ mode: 'system', kitGroupKeys: [WEEK_1, WEEK_2] }), NO_MANUAL_FIELDS, periods);
    expect(next).toMatchObject({
      concept: 'kit_bonus',
      periodId: '',
      periodStart: '2026-11-16',
      periodEnd: '2026-11-29',
      description: 'Bono de inscripción del 16 nov 2026 al 29 nov 2026',
    });
  });

  it('comisión y bonos juntos: concepto «Otro», fechas de los bonos y sin periodo', () => {
    const s = statement();
    const selection = pick({ mode: 'system', commissionIds: ['c-oct'], kitGroupKeys: [WEEK_1] });
    expect(selectionPeriodId(s, selection)).toBeNull();
    expect(proposeFreeReceiptDraft(EMPTY_FREE_RECEIPT_DRAFT, s, selection, NO_MANUAL_FIELDS, periods)).toMatchObject({
      concept: 'other',
      periodId: '',
      periodStart: '2026-11-16',
      periodEnd: '2026-11-22',
      description: 'Pago del 16 nov 2026 al 22 nov 2026',
    });
  });

  it('al quitar lo elegido, lo propuesto se retira en vez de quedarse viejo', () => {
    const s = statement();
    const proposed = proposeFreeReceiptDraft(EMPTY_FREE_RECEIPT_DRAFT, s, pick({ mode: 'system', commissionIds: ['c-oct'] }), NO_MANUAL_FIELDS, periods);
    const cleared = proposeFreeReceiptDraft(proposed, s, pick({ mode: 'system' }), NO_MANUAL_FIELDS, periods);
    expect(cleared).toMatchObject({ concept: '', periodId: '', periodStart: '', periodEnd: '', description: '' });
  });

  it('lo que Tesorería escribió a mano no se toca', () => {
    const s = statement();
    const typed = { ...EMPTY_FREE_RECEIPT_DRAFT, concept: 'rank_bonus' as const, periodId: 'p75', periodStart: '2026-10-05', periodEnd: '2026-10-25', description: 'Texto propio' };
    const next = proposeFreeReceiptDraft(typed, s, pick({ mode: 'system', commissionIds: ['c-oct'] }), { concept: true, period: true, dates: true, description: true }, periods);
    expect(next).toEqual(typed);
    // Solo las fechas a mano: lo demás se sigue proponiendo, con esas fechas en la descripción.
    const partial = proposeFreeReceiptDraft(typed, s, pick({ mode: 'system', commissionIds: ['c-oct'] }), { ...NO_MANUAL_FIELDS, dates: true }, periods);
    expect(partial).toMatchObject({ concept: 'commission', periodId: 'p74', periodStart: '2026-10-05', periodEnd: '2026-10-25', description: 'Comisión del 5 oct 2026 al 25 oct 2026' });
  });

  it('periodo elegido a mano sin cubrir nada: propone las fechas de ese periodo', () => {
    const s = statement();
    const next = proposeFreeReceiptDraft({ ...EMPTY_FREE_RECEIPT_DRAFT, concept: 'rank_bonus', periodId: 'p75' }, s, EMPTY_COVER_SELECTION, { ...NO_MANUAL_FIELDS, concept: true, period: true }, periods);
    expect(next).toMatchObject({ periodId: 'p75', periodStart: '2026-11-01', periodEnd: '2026-11-30', description: 'Bono de rango del 1 nov 2026 al 30 nov 2026' });
  });

  it('adeudos: el concepto y el periodo que comparten; si difieren, «Otro» y sin periodo', () => {
    const same = statement({
      manualEntries: [entry({ entryId: 'e-1', concept: 'commission', periodId: 'p74' }), entry({ entryId: 'e-2', concept: 'commission', periodId: 'p74' })],
    });
    const both = pick({ mode: 'debts', entryIds: ['e-1', 'e-2'] });
    expect(selectionConcept(same, both)).toBe('commission');
    expect(selectionPeriodId(same, both)).toBe('p74');
    const mixed = statement({
      manualEntries: [entry({ entryId: 'e-1', concept: 'commission', periodId: 'p74' }), entry({ entryId: 'e-2', concept: 'kit_bonus', periodId: null })],
    });
    expect(selectionConcept(mixed, both)).toBe('other');
    expect(selectionPeriodId(mixed, both)).toBeNull();
  });
});

describe('Estado de cuenta: renglones cubiertos, resumen y vista previa', () => {
  const cfdi = (status: string, uuid: string | null = null) => ({ invoiceId: 'inv', kind: 'payroll' as const, status, uuid, stampedAt: null, error: null });

  it('partidas cubiertas: se enseñan tres y el resto se pliega, pero nunca una sola', () => {
    const covers = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
    expect(COVERS_VISIBLE).toBe(3);
    expect(splitCovers(covers(3), false)).toEqual({ visible: [1, 2, 3], hidden: 0, foldable: false });
    // Con cuatro no se pliega una sola: se enseñan las cuatro.
    expect(splitCovers(covers(4), false)).toEqual({ visible: [1, 2, 3, 4], hidden: 0, foldable: false });
    expect(splitCovers(covers(10), false)).toEqual({ visible: [1, 2, 3], hidden: 7, foldable: true });
    expect(splitCovers(covers(10), true)).toEqual({ visible: covers(10), hidden: 0, foldable: true });
    expect(splitCovers(null, false)).toEqual({ visible: [], hidden: 0, foldable: false });
  });

  it('la marca «Cubierto por recibo libre» lleva al renglón de ese recibo', () => {
    expect(freeReceiptAnchorId('r-1')).toBe('recibo-libre-r-1');
    expect(freeReceiptAnchorId(' r-2 ')).toBe('recibo-libre-r-2');
  });

  it('el renglón cubierto enseña el comprobante del recibo libre, no «Sin recibo»', () => {
    const list = [receipt({ receiptId: 'r-1' }), receipt({ receiptId: 'r-2', receipt: cfdi('stamped', 'A1B2C3D4-0000') })];
    const pending = coveredReceiptView('r-1', list);
    expect(pending).toMatchObject({ tone: 'amber', text: 'Por timbrar' });
    expect(pending?.title).toMatch(/Recibos libres/);
    expect(coveredReceiptView('r-2', list)).toMatchObject({ tone: 'green', text: 'Timbrado · A1B2C3D4' });
    // Sin recibo libre, o si no viene en la lista: el renglón usa su comprobante de siempre.
    expect(coveredReceiptView(null, list)).toBeNull();
    expect(coveredReceiptView('r-9', list)).toBeNull();
    expect(coveredReceiptView('r-1', undefined)).toBeNull();
  });

  it('«Por pagar» en negativo se enseña como «Pagado de más», en positivo', () => {
    expect(pendingTotalView(1500.5)).toEqual({ label: 'Por pagar', amount: 1500.5, hint: 'Sin pago registrado', overpaid: false });
    expect(pendingTotalView(0)).toMatchObject({ label: 'Por pagar', amount: 0, overpaid: false });
    expect(pendingTotalView(-4000)).toEqual({ label: 'Pagado de más', amount: 4000, hint: 'Se le pagó más de lo que tiene ganado', overpaid: true });
    expect(pendingTotalView(null)).toMatchObject({ label: 'Por pagar', amount: 0 });
  });

  it('aviso de que los totales incluyen lo capturado a mano (solo lo vivo)', () => {
    expect(ledgerTotalsNote(statement({ manualEntries: [], freeReceipts: [] }))).toBeNull();
    expect(ledgerTotalsNote(statement({ manualEntries: [entry()], freeReceipts: [] }))).toBe('Estos totales ya incluyen 1 movimiento manual (está más abajo).');
    expect(ledgerTotalsNote(statement({ freeReceipts: [receipt()] }))).toBe('Estos totales ya incluyen 2 movimientos manuales y 1 recibo libre (están más abajo).');
    const reverted = statement({
      manualEntries: [entry({ revertedAt: '2026-12-07T19:00:00.000Z' })],
      freeReceipts: [receipt({ revertedAt: '2026-12-07T19:00:00.000Z' }), receipt({ receiptId: 'r-2' }), receipt({ receiptId: 'r-3' })],
    });
    expect(ledgerTotalsNote(reverted)).toBe('Estos totales ya incluyen 2 recibos libres (están más abajo).');
  });

  it('datos de nómina en la vista previa: listos, faltantes, o ya dichos como error', () => {
    expect(previewPayrollNote({ payrollReady: true, payrollMissing: [], errors: [] })).toEqual({ tone: 'ok', missing: [] });
    expect(previewPayrollNote({ payrollReady: false, payrollMissing: ['Falta su CURP', ' '], errors: [] })).toEqual({ tone: 'warn', missing: ['Falta su CURP'] });
    expect(
      previewPayrollNote({ payrollReady: false, payrollMissing: ['Falta su CURP'], errors: [{ code: 'FREE_RECEIPT_PAYROLL_DATA_MISSING', message: 'Faltan datos' }] }),
    ).toEqual({ tone: 'hidden', missing: [] });
  });
});
