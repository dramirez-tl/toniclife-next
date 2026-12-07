import { describe, expect, it } from 'vitest';
import type {
  StatementCedeaBonus,
  StatementCommission,
  StatementKitBonusGroup,
  StatementReceipt,
} from '@/types/distributor-statement';
import {
  canSeeStatement,
  cedeaReceiptView,
  commissionBucketView,
  commissionLink,
  commissionPaymentView,
  commissionReceiptView,
  hasEstimate,
  kitBonusGroupTitle,
  kitBonusLink,
  kitBonusReceiptView,
  kitBonusStatusView,
  noReceiptView,
  paymentMethodLabel,
  payrollNote,
  purchaseRange,
  receiptStatusBucket,
  receiptView,
  regimeLabel,
  shortUuid,
  showsHeld,
  sortCommissions,
  sortKitBonuses,
  sortedTotals,
  splitCommissions,
  statementErrorText,
  statementIsEmpty,
  taxParts,
} from '@/lib/treasury/distributor-statement';

const commission = (over: Partial<StatementCommission> = {}): StatementCommission => ({
  commissionId: 'c75',
  periodId: 'p75',
  periodNumber: 75,
  periodName: 'NOVIEMBRE 2026',
  periodClosed: true,
  commissionType: 'mlm',
  taxRegime: 'ASIMILADOS',
  currencyCode: 'MXN',
  subtotal: 4078.6,
  isr: 223.2,
  iva: 0,
  ivaWithholding: 0,
  resico: 0,
  net: 3855.4,
  status: 'paid',
  bucket: 'paid',
  source: 'v2',
  paidAt: '2026-12-04',
  paidReference: 'SPEI 041226',
  paymentMethod: 'transfer',
  paidAmount: 3855.4,
  payoutCurrencyCode: null,
  payoutAmount: null,
  companyWithheld: 0,
  receiptPayment: null,
  receipt: null,
  ...over,
});

const receipt = (over: Partial<StatementReceipt> = {}): StatementReceipt => ({
  invoiceId: 'inv1',
  kind: 'payroll',
  status: 'stamped',
  uuid: 'A1B2C3D4-0000-4000-8000-000000000001',
  stampedAt: '2026-12-04T21:37:00.000Z',
  error: null,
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
  bonuses: 6,
  subtotal: 6000,
  isr: 346.17,
  iva: 0,
  ivaWithholding: 0,
  resico: 0,
  net: 5653.83,
  paidAt: null,
  paymentReference: null,
  paymentIds: [],
  receipt: null,
  items: [
    { itemId: 'i1', buyerNumber: '900201', kitCode: 'KPM06', kitType: 'premium', purchaseDate: '2026-11-17', documentNumber: '414-20261117-0020', subtotal: 1000, net: 942.3 },
    { itemId: 'i2', buyerNumber: '900202', kitCode: 'KPM06', kitType: 'premium', purchaseDate: '2026-11-21', documentNumber: '414-20261121-0002', subtotal: 1000, net: 942.3 },
  ],
  ...over,
});

const cedea = (over: Partial<StatementCedeaBonus> = {}): StatementCedeaBonus => ({
  paymentId: 'cp1',
  branchCode: '900',
  branchName: 'CEDEA de ejemplo',
  periodNumber: 75,
  periodName: 'NOVIEMBRE 2026',
  currencyCode: 'MXN',
  subtotal: 12000,
  isr: 950.5,
  net: 11049.5,
  paidAt: '2026-12-03',
  reference: 'SPEI 031226',
  receipt: null,
  ...over,
});

describe('Estado de cuenta: quién ve la pestaña', () => {
  it('la ve quien tiene el permiso de Tesorería (commissions:validate)', () => {
    expect(canSeeStatement(['commissions:validate'], ['tesoreria'])).toBe(true);
    expect(canSeeStatement(['customers:read', 'commissions:validate'], ['administrador'])).toBe(true);
  });

  it('super administrador y comodines también', () => {
    expect(canSeeStatement([], ['super_admin'])).toBe(true);
    expect(canSeeStatement(['commissions:*'], ['otro'])).toBe(true);
    expect(canSeeStatement(['*'], ['otro'])).toBe(true);
    expect(canSeeStatement(['*:*'], ['otro'])).toBe(true);
  });

  it('no la ve quien solo consulta distribuidores o comisiones', () => {
    expect(canSeeStatement(['customers:read'], ['call_center'])).toBe(false);
    expect(canSeeStatement(['commissions:read', 'customers:read'], ['contabilidad'])).toBe(false);
    expect(canSeeStatement(['mlm:read', 'mlm:pay'], ['operaciones'])).toBe(false);
    expect(canSeeStatement(['commissions:validated'], ['x'])).toBe(false);
  });

  it('sin sesión no se muestra', () => {
    expect(canSeeStatement(null, null)).toBe(false);
    expect(canSeeStatement(undefined, undefined)).toBe(false);
    expect(canSeeStatement([], [])).toBe(false);
  });
});

describe('Estado de cuenta: resumen', () => {
  it('pesos primero y cada moneda por separado', () => {
    const totals = [
      { currencyCode: 'USD', earned: 10, paid: 5, pending: 5, held: 0 },
      { currencyCode: 'COP', earned: 1, paid: 1, pending: 0, held: 0 },
      { currencyCode: 'MXN', earned: 100, paid: 60, pending: 40, held: 0 },
    ];
    expect(sortedTotals(totals).map((t) => t.currencyCode)).toEqual(['MXN', 'COP', 'USD']);
    // No toca el arreglo recibido ni las cifras.
    expect(totals.map((t) => t.currencyCode)).toEqual(['USD', 'COP', 'MXN']);
    expect(sortedTotals(totals)[0]).toEqual({ currencyCode: 'MXN', earned: 100, paid: 60, pending: 40, held: 0 });
    expect(sortedTotals(null)).toEqual([]);
  });

  it('«Apartado» solo cuando hay algo apartado', () => {
    expect(showsHeld({ currencyCode: 'MXN', earned: 1, paid: 0, pending: 1, held: 0 })).toBe(false);
    expect(showsHeld({ currencyCode: 'MXN', earned: 1, paid: 0, pending: 1, held: 609 })).toBe(true);
  });

  it('avisa cuando hay un estimado del periodo en curso', () => {
    expect(hasEstimate({ commissions: [commission(), commission({ bucket: 'estimate', status: 'calculated' })] })).toBe(true);
    expect(hasEstimate({ commissions: [commission()] })).toBe(false);
    expect(hasEstimate({ commissions: [] })).toBe(false);
  });

  it('vacío = sin comisiones, sin bonos de inscripción y sin bono CEDEA', () => {
    expect(statementIsEmpty({ commissions: [], kitBonuses: [], cedeaBonuses: [] })).toBe(true);
    expect(statementIsEmpty({ commissions: [commission()], kitBonuses: [], cedeaBonuses: [] })).toBe(false);
    expect(statementIsEmpty({ commissions: [], kitBonuses: [group()], cedeaBonuses: [] })).toBe(false);
    expect(statementIsEmpty({ commissions: [], kitBonuses: [], cedeaBonuses: [cedea()] })).toBe(false);
  });
});

describe('Estado de cuenta: datos para el recibo de nómina', () => {
  const base = { commissionRegime: 'ASIMILADOS', currencyCode: 'MXN', payrollReady: true, payrollMissing: [] as string[] };

  it('asimilados en pesos con todo: listo', () => {
    expect(payrollNote(base)).toEqual({ tone: 'ok', text: 'Tiene los datos para su recibo de nómina.', missing: [] });
  });

  it('asimilados con faltantes: los lista con las palabras del servidor, sin repetir', () => {
    const note = payrollNote({ ...base, payrollReady: false, payrollMissing: ['Falta la CURP.', ' Falta el código postal. ', 'Falta la CURP.', ''] });
    expect(note.tone).toBe('warn');
    expect(note.missing).toEqual(['Falta la CURP.', 'Falta el código postal.']);
  });

  it('asimilados sin datos y sin detalle: mensaje genérico del panel de datos', () => {
    expect(payrollNote({ ...base, payrollReady: false }).missing).toEqual(['Faltan datos del distribuidor.']);
  });

  it('otros regímenes no llevan recibo de nómina y no se dice que «faltan datos»', () => {
    expect(payrollNote({ ...base, commissionRegime: 'RESICO', payrollReady: false, payrollMissing: ['Falta la CURP.'] })).toEqual({
      tone: 'muted',
      text: 'Cobra como RESICO: emite su propia factura, no lleva recibo de nómina.',
      missing: [],
    });
    expect(payrollNote({ ...base, commissionRegime: 'SIN_IMPUESTO', payrollReady: false }).text).toBe('Cobra sin impuestos: no lleva comprobante fiscal.');
    expect(payrollNote({ ...base, commissionRegime: 'moral', payrollReady: false }).text).toContain('Persona moral');
  });

  it('sin régimen asignado: aviso', () => {
    const note = payrollNote({ ...base, commissionRegime: null, payrollReady: false });
    expect(note.tone).toBe('warn');
    expect(note.text).toContain('No tiene régimen fiscal de comisión');
  });

  it('asimilados que cobra en otra moneda: el recibo solo aplica en pesos', () => {
    expect(payrollNote({ ...base, currencyCode: 'USD' }).tone).toBe('muted');
  });
});

describe('Estado de cuenta: comisiones', () => {
  it('nombra cada situación como la lee Tesorería', () => {
    expect(commissionBucketView({ bucket: 'estimate', status: 'calculated' }).label).toBe('Estimado del periodo en curso');
    expect(commissionBucketView({ bucket: 'pending', status: 'calculated' })).toMatchObject({ label: 'Por pagar', tone: 'warning' });
    expect(commissionBucketView({ bucket: 'paid', status: 'paid' })).toMatchObject({ label: 'Pagada', tone: 'success' });
    expect(commissionBucketView({ bucket: 'cancelled', status: 'cancelled' })).toMatchObject({ label: 'Cancelada', tone: 'destructive' });
  });

  it('por pagar y ya aprobada: lo dice en la explicación', () => {
    expect(commissionBucketView({ bucket: 'pending', status: 'approved' }).hint).toBe('Aprobada para pago y todavía sin pagar.');
  });

  it('el estimado se escribe en dos renglones (insignia corta + «del periodo en curso»); los demás en uno', () => {
    expect(commissionBucketView({ bucket: 'estimate', status: 'calculated' })).toMatchObject({ badge: 'Estimado', sub: 'del periodo en curso', tone: 'outline' });
    expect(commissionBucketView({ bucket: 'paid', status: 'paid' })).toMatchObject({ badge: 'Pagada', sub: null });
    expect(commissionBucketView({ bucket: 'pending', status: 'approved' })).toMatchObject({ badge: 'Por pagar', sub: null });
  });

  it('un cajón desconocido se enseña tal cual, sin romper', () => {
    // @ts-expect-error valor que el contrato no contempla
    expect(commissionBucketView({ bucket: 'otro', status: 'paid' })).toEqual({ label: 'otro', badge: 'otro', sub: null, tone: 'secondary', hint: '' });
  });

  it('ordena del periodo más reciente al más antiguo sin tocar el original', () => {
    const rows = [commission({ commissionId: 'a', periodNumber: 63 }), commission({ commissionId: 'b', periodNumber: 76 }), commission({ commissionId: 'c', periodNumber: 74 })];
    expect(sortCommissions(rows).map((r) => r.periodNumber)).toEqual([76, 74, 63]);
    expect(rows.map((r) => r.periodNumber)).toEqual([63, 76, 74]);
    expect(sortCommissions(null)).toEqual([]);
  });

  it('a la vista los últimos 12 periodos; el resto tras «Ver todos los periodos»', () => {
    const rows = Array.from({ length: 20 }, (_, i) => commission({ commissionId: `c${i}`, periodNumber: 57 + i }));
    const { recent, older } = splitCommissions(rows);
    expect(recent).toHaveLength(12);
    expect(recent[0].periodNumber).toBe(76);
    expect(recent[11].periodNumber).toBe(65);
    expect(older.map((r) => r.periodNumber)).toEqual([64, 63, 62, 61, 60, 59, 58, 57]);
  });

  it('dos comisiones del mismo periodo cuentan como un solo periodo', () => {
    const rows = [
      commission({ commissionId: 'a', periodNumber: 75, commissionType: 'mlm' }),
      commission({ commissionId: 'b', periodNumber: 75, commissionType: 'adjustment' }),
      commission({ commissionId: 'c', periodNumber: 74 }),
    ];
    const { recent, older } = splitCommissions(rows, 1);
    expect(recent.map((r) => r.commissionId)).toEqual(['b', 'a']);
    expect(older.map((r) => r.commissionId)).toEqual(['c']);
  });

  it('con 12 periodos o menos no hay nada escondido', () => {
    expect(splitCommissions([commission()]).older).toEqual([]);
    expect(splitCommissions([]).recent).toEqual([]);
  });

  it('impuestos: solo los que valen más de cero, con su signo', () => {
    expect(taxParts({ iva: 0, ivaWithholding: 0, isr: 223.2, resico: 0 })).toEqual([{ label: 'ISR', sign: '-', amount: 223.2 }]);
    expect(taxParts({ iva: 2916.45, ivaWithholding: 1944.3, isr: 0, resico: 227.85 })).toEqual([
      { label: 'IVA', sign: '+', amount: 2916.45 },
      { label: 'Ret. IVA', sign: '-', amount: 1944.3 },
      { label: 'RESICO', sign: '-', amount: 227.85 },
    ]);
    expect(taxParts({ iva: 0, ivaWithholding: 0, isr: 0, resico: 0 })).toEqual([]);
    expect(taxParts({})).toEqual([]);
  });

  it('pago de una comisión pagada: fecha, referencia y forma', () => {
    expect(commissionPaymentView(commission())).toEqual({
      kind: 'paid',
      date: '2026-12-04',
      reference: 'SPEI 041226',
      method: 'Transferencia',
      deposited: null,
      withheld: 0,
      payout: null,
    });
  });

  it('con retención por convenio: enseña lo retenido y lo depositado', () => {
    const view = commissionPaymentView(commission({ paidAmount: 3355.4, companyWithheld: 500 }));
    expect(view.withheld).toBe(500);
    expect(view.deposited).toBe(3355.4);
  });

  it('pagada en otra moneda: enseña ese importe y no lo compara con el neto', () => {
    const view = commissionPaymentView(commission({ currencyCode: 'MXN', payoutCurrencyCode: 'USD', payoutAmount: 204.78, paidAmount: 204.78 }));
    expect(view.payout).toEqual({ currencyCode: 'USD', amount: 204.78 });
    expect(view.deposited).toBeNull();
  });

  it('misma moneda de pago que la comisión: no se repite el importe', () => {
    expect(commissionPaymentView(commission({ payoutCurrencyCode: 'mxn', payoutAmount: 3855.4 })).payout).toBeNull();
  });

  it('depósito registrado para el recibo pero la comisión sigue «por pagar»', () => {
    const view = commissionPaymentView(
      commission({
        bucket: 'pending',
        status: 'calculated',
        paidAt: null,
        paidReference: null,
        paymentMethod: null,
        paidAmount: null,
        receiptPayment: { paymentId: 'rp1', paidAt: '2026-12-04', reference: 'SPEI 041226', subtotal: 4078.6, isr: 223.2, total: 3855.4 },
      }),
    );
    expect(view).toMatchObject({ kind: 'deposit_only', date: '2026-12-04', reference: 'SPEI 041226', deposited: null });
  });

  it('sin pago: nada que enseñar (por pagar, estimado o cancelada)', () => {
    for (const bucket of ['pending', 'estimate', 'cancelled'] as const) {
      expect(commissionPaymentView(commission({ bucket, status: bucket === 'cancelled' ? 'cancelled' : 'calculated', paidAt: null, paidReference: null, paymentMethod: null, paidAmount: null })).kind).toBe('none');
    }
  });

  it('enlace a Tesorería › Comisiones del periodo, buscando al distribuidor', () => {
    expect(commissionLink(commission(), '900100')).toBe('/admin/comisiones?period=p75&search=900100');
    expect(commissionLink(commission({ receipt: receipt() }), '900100')).toBe('/admin/comisiones?period=p75&search=900100&vista=recibos');
    // Las importadas del sistema anterior no se gestionan en esa pantalla.
    expect(commissionLink(commission({ source: 'legacy' }), '900100')).toBeNull();
  });

  it('formas de pago y regímenes en palabras', () => {
    expect(paymentMethodLabel('transfer')).toBe('Transferencia');
    expect(paymentMethodLabel('check')).toBe('Cheque');
    expect(paymentMethodLabel('cash')).toBe('Efectivo');
    expect(paymentMethodLabel('otro')).toBe('otro');
    expect(paymentMethodLabel(null)).toBeNull();
    expect(regimeLabel('ASIMILADOS')).toBe('Asimilados');
    expect(regimeLabel('sin_impuesto')).toBe('Sin impuestos');
    expect(regimeLabel(null)).toBe('Sin régimen');
    expect(regimeLabel('NUEVO')).toBe('NUEVO');
  });
});

describe('Estado de cuenta: comprobantes', () => {
  it('agrupa los estatus de facturación', () => {
    expect(receiptStatusBucket('stamped')).toBe('stamped');
    expect(receiptStatusBucket('sent')).toBe('stamped');
    expect(receiptStatusBucket('pending')).toBe('in_progress');
    expect(receiptStatusBucket('stamping')).toBe('in_progress');
    expect(receiptStatusBucket('in_progress')).toBe('in_progress');
    expect(receiptStatusBucket('error')).toBe('rejected');
    expect(receiptStatusBucket('cancel_pending')).toBe('cancel_pending');
    expect(receiptStatusBucket('cancelled')).toBe('cancelled');
    expect(receiptStatusBucket('raro')).toBe('other');
    expect(receiptStatusBucket(null)).toBe('other');
  });

  it('recibo timbrado: «Timbrado» y los primeros 8 del folio fiscal', () => {
    expect(receiptView(receipt())).toMatchObject({ tone: 'green', text: 'Timbrado · A1B2C3D4' });
    expect(shortUuid('A1B2C3D4-0000-4000-8000-000000000001')).toBe('A1B2C3D4');
    expect(receiptView(receipt({ uuid: null })).text).toBe('Timbrado');
  });

  it('en proceso y rechazado (con el motivo a la vista)', () => {
    expect(receiptView(receipt({ status: 'stamping', uuid: null }))).toMatchObject({ tone: 'blue', text: 'En proceso' });
    const rejected = receiptView(receipt({ status: 'error', uuid: null, error: 'El RFC del receptor no está en la lista del SAT.' }));
    expect(rejected).toMatchObject({ tone: 'red', text: 'Rechazado', detail: 'El RFC del receptor no está en la lista del SAT.' });
  });

  it('cancelado, cancelación en trámite y estatus desconocido', () => {
    expect(receiptView(receipt({ status: 'cancelled' })).text).toBe('Recibo cancelado');
    expect(receiptView(receipt({ status: 'cancel_pending' })).text).toBe('Cancelación en trámite');
    expect(receiptView(receipt({ status: 'raro' }))).toMatchObject({ tone: 'gray', text: 'raro' });
  });

  it('factura que emitió el distribuidor', () => {
    expect(receiptView(receipt({ kind: 'received_cfdi', status: 'registered' }))).toMatchObject({ tone: 'green', text: 'CFDI del distribuidor · A1B2C3D4' });
    expect(receiptView(receipt({ kind: 'received_cfdi', status: 'cancelled' })).text).toBe('CFDI cancelado');
  });

  it('sin comprobante: depende de si ya se pagó, del régimen y de la moneda', () => {
    expect(noReceiptView({ paid: false, regime: 'ASIMILADOS', currencyCode: 'MXN' }).text).toBe('—');
    expect(noReceiptView({ paid: true, regime: 'ASIMILADOS', currencyCode: 'MXN' })).toMatchObject({ tone: 'amber', text: 'Sin recibo' });
    expect(noReceiptView({ paid: true, regime: 'ASIMILADOS', currencyCode: 'USD' }).text).toBe('Solo en pesos');
    expect(noReceiptView({ paid: true, regime: 'SIN_IMPUESTO', currencyCode: 'USD' }).text).toBe('Sin comprobante');
    expect(noReceiptView({ paid: true, regime: 'RESICO', currencyCode: 'MXN' }).text).toBe('Emite su factura');
    expect(noReceiptView({ paid: true, regime: 'RESICO', currencyCode: 'MXN', tracksReceivedCfdi: true })).toMatchObject({ tone: 'amber', text: 'Sin CFDI' });
    expect(noReceiptView({ paid: true, regime: null, currencyCode: 'MXN' }).text).toBe('—');
    // Lo pagado en el sistema anterior no se marca como «sin recibo».
    expect(noReceiptView({ paid: true, regime: 'ASIMILADOS', currencyCode: 'MXN', legacy: true }).tone).toBe('none');
  });

  it('comisión: con recibo manda el recibo; sin él, la razón', () => {
    expect(commissionReceiptView(commission({ receipt: receipt() })).text).toBe('Timbrado · A1B2C3D4');
    expect(commissionReceiptView(commission()).text).toBe('Sin recibo');
    expect(commissionReceiptView(commission({ bucket: 'pending', status: 'calculated' })).text).toBe('—');
    expect(commissionReceiptView(commission({ source: 'legacy' })).tone).toBe('none');
    expect(commissionReceiptView(commission({ taxRegime: 'FIC' })).text).toBe('Emite su factura');
    expect(commissionReceiptView(commission({ bucket: 'cancelled', status: 'cancelled' })).text).toBe('—');
    // Depósito registrado para el recibo aunque siga «por pagar»: ya debería tener recibo.
    expect(
      commissionReceiptView(
        commission({ bucket: 'pending', status: 'calculated', receiptPayment: { paymentId: 'rp', paidAt: '2026-12-04', reference: null, subtotal: 1, isr: 0, total: 1 } }),
      ).text,
    ).toBe('Sin recibo');
  });

  it('bonos de inscripción y bono CEDEA', () => {
    expect(kitBonusReceiptView(group()).text).toBe('—');
    expect(kitBonusReceiptView(group({ status: 'paid', paidAt: '2026-11-27' })).text).toBe('Sin recibo');
    expect(kitBonusReceiptView(group({ status: 'paid', regime: 'RESICO' })).text).toBe('Sin CFDI');
    expect(kitBonusReceiptView(group({ status: 'paid', receipt: receipt() })).text).toBe('Timbrado · A1B2C3D4');
    expect(cedeaReceiptView(cedea()).text).toBe('Sin recibo');
    expect(cedeaReceiptView(cedea({ receipt: receipt({ status: 'error', error: 'x' }) })).text).toBe('Rechazado');
    expect(cedeaReceiptView(cedea({ currencyCode: 'USD' })).text).toBe('Solo en pesos');
  });
});

describe('Estado de cuenta: bonos de inscripción', () => {
  it('nombra cada estatus', () => {
    expect(kitBonusStatusView({ status: 'pending', holdReason: null })).toMatchObject({ label: 'Por pagar', tone: 'warning' });
    expect(kitBonusStatusView({ status: 'paid', holdReason: null })).toMatchObject({ label: 'Pagado', tone: 'success' });
    expect(kitBonusStatusView({ status: 'excluded', holdReason: null }).label).toBe('No pagado');
    // «No pagado» y «Apartado» no pueden verse igual (en este tema secondary e info son el mismo azul).
    expect(kitBonusStatusView({ status: 'excluded', holdReason: null }).tone).toBe('outline');
    expect(kitBonusStatusView({ status: 'held', holdReason: null }).tone).toBe('info');
    const held = kitBonusStatusView({ status: 'held', holdReason: 'REGIME_MISSING' });
    expect(held.label).toBe('Apartado');
    expect(held.hint).toContain('no tiene régimen fiscal');
  });

  it('rango de compras del grupo', () => {
    expect(purchaseRange(group().items)).toEqual({ from: '2026-11-17', to: '2026-11-21' });
    expect(purchaseRange([{ purchaseDate: '2026-11-24T20:43:22.000Z' }])).toEqual({ from: '2026-11-24', to: '2026-11-24' });
    expect(purchaseRange([])).toBeNull();
    expect(purchaseRange([{ purchaseDate: 'sin fecha' }])).toBeNull();
  });

  it('título: por semana; pagado por depósito; o por fechas de compra', () => {
    expect(kitBonusGroupTitle(group())).toEqual({ kind: 'week', from: '2026-11-16', to: '2026-11-22' });
    expect(kitBonusGroupTitle(group({ weekStart: null, weekEnd: null, status: 'paid', paidAt: '2026-11-27' }))).toEqual({
      kind: 'paid',
      date: '2026-11-27',
      purchases: { from: '2026-11-17', to: '2026-11-21' },
    });
    expect(kitBonusGroupTitle(group({ weekStart: null, weekEnd: null }))).toEqual({ kind: 'purchases', from: '2026-11-17', to: '2026-11-21' });
    expect(kitBonusGroupTitle(group({ weekStart: null, weekEnd: null, items: [] }))).toEqual({ kind: 'unknown' });
  });

  it('ordena de lo más reciente a lo más antiguo; a igual fecha, primero lo que falta por pagar', () => {
    const groups = [
      group({ key: 'oct', weekStart: '2026-10-12', weekEnd: '2026-10-18' }),
      group({ key: 'nov2-paid', weekStart: '2026-11-23', weekEnd: '2026-11-29', status: 'paid' }),
      group({ key: 'nov2-pending', weekStart: '2026-11-23', weekEnd: '2026-11-29' }),
      group({ key: 'pagado', weekStart: null, weekEnd: null, status: 'paid', paidAt: '2026-12-04' }),
      group({ key: 'nov1', weekStart: '2026-11-16', weekEnd: '2026-11-22' }),
    ];
    expect(sortKitBonuses(groups).map((g) => g.key)).toEqual(['pagado', 'nov2-pending', 'nov2-paid', 'nov1', 'oct']);
    expect(groups[0].key).toBe('oct');
  });

  it('enlace a Tesorería › Bono de inscripción con el rango del grupo y el patrocinador', () => {
    expect(kitBonusLink(group(), '900100')).toBe('/admin/tesoreria/bonos?de=2026-11-16&hasta=2026-11-22&q=900100&sucursal=all');
    expect(kitBonusLink(group({ weekStart: null, weekEnd: null }), '900100')).toBe('/admin/tesoreria/bonos?de=2026-11-17&hasta=2026-11-21&q=900100&sucursal=all');
    expect(kitBonusLink(group({ weekStart: null, weekEnd: null, items: [] }), '900100')).toBeNull();
    // Un grupo con compras a más de un año de distancia no cabe en esa pantalla.
    expect(
      kitBonusLink(
        group({
          weekStart: null,
          weekEnd: null,
          items: [
            { itemId: 'a', buyerNumber: '1', kitCode: 'K', kitType: null, purchaseDate: '2025-01-01', documentNumber: null, subtotal: 1, net: 1 },
            { itemId: 'b', buyerNumber: '2', kitCode: 'K', kitType: null, purchaseDate: '2026-11-21', documentNumber: null, subtotal: 1, net: 1 },
          ],
        }),
        '900100',
      ),
    ).toBeNull();
  });
});

describe('Estado de cuenta: errores al cargar', () => {
  it('dice qué pasó en palabras', () => {
    expect(statementErrorText(403, 'Forbidden')).toContain('no tiene permiso');
    expect(statementErrorText(404, 'Not Found')).toContain('todavía no está disponible');
    expect(statementErrorText(500, 'Algo falló')).toBe('Algo falló');
    expect(statementErrorText(null, '')).toBe('No se pudo cargar el estado de cuenta.');
  });
});

describe('Estado de cuenta: datos extra del servidor', () => {
  it('kits sin importe: el aviso solo sale cuando hay alguno y concuerda en número', async () => {
    const { kitBonusesWithoutAmountNote } = await import('@/lib/treasury/distributor-statement');
    expect(kitBonusesWithoutAmountNote(0)).toBeNull();
    expect(kitBonusesWithoutAmountNote(undefined)).toBeNull();
    expect(kitBonusesWithoutAmountNote(null)).toBeNull();
    expect(kitBonusesWithoutAmountNote(Number.NaN)).toBeNull();
    expect(kitBonusesWithoutAmountNote(-2)).toBeNull();
    expect(kitBonusesWithoutAmountNote(1)).toMatch(/^Además, 1 kit de sus inscritos no genera bono/);
    expect(kitBonusesWithoutAmountNote(4)).toMatch(/^Además, 4 kits de sus inscritos no generan bono/);
  });

  it('bono apartado: sin régimen usa el texto de la pantalla; otro motivo, el que explica el servidor', async () => {
    const { kitBonusStatusView } = await import('@/lib/treasury/distributor-statement');
    const noRegime = kitBonusStatusView({ status: 'held', holdReason: 'REGIME_MISSING', holdMessage: 'texto del servidor' });
    expect(noRegime.label).toBe('Apartado');
    expect(noRegime.hint).toMatch(/no tiene régimen fiscal/);
    const other = kitBonusStatusView({ status: 'held', holdReason: 'OTRO', holdMessage: ' Falta validar sus documentos. ' });
    expect(other.hint).toBe('Falta validar sus documentos.');
    const none = kitBonusStatusView({ status: 'held', holdReason: null });
    expect(none.hint).toMatch(/Apartado/);
    // Un grupo que no está apartado no usa ese mensaje.
    expect(kitBonusStatusView({ status: 'pending', holdReason: null, holdMessage: 'x' }).hint).not.toBe('x');
  });
});

describe('Estado de cuenta: comisión en la moneda de pago', () => {
  it('sin conversión se muestra como se guarda', async () => {
    const { commissionAmounts } = await import('@/lib/treasury/distributor-statement');
    const v = commissionAmounts({ currencyCode: 'MXN', subtotal: 4078.6, net: 3855.4, payEquivalent: null, payRateMissing: false });
    expect(v).toEqual({ currency: 'MXN', subtotal: 4078.6, net: 3855.4, stored: null, rateMissing: false });
    // Una respuesta sin esos campos (servidor anterior) tampoco rompe.
    expect(commissionAmounts({ currencyCode: 'mxn ', subtotal: 10, net: 9 }).currency).toBe('MXN');
  });

  it('con equivalente en la moneda de pago se muestra ese y se dice de cuántos pesos sale', async () => {
    const { commissionAmounts } = await import('@/lib/treasury/distributor-statement');
    const v = commissionAmounts({
      currencyCode: 'MXN',
      subtotal: 181490.9,
      net: 181490.9,
      payEquivalent: { currencyCode: 'usd', subtotal: 9639.89, net: 9639.89, rate: 18.8271 },
      payRateMissing: false,
    });
    expect(v.currency).toBe('USD');
    expect(v.net).toBe(9639.89);
    expect(v.subtotal).toBe(9639.89);
    expect(v.stored).toEqual({ currency: 'MXN', net: 181490.9, rate: 18.8271 });
    expect(v.rateMissing).toBe(false);
  });

  it('sin tipo de cambio del periodo se queda en su moneda y lo avisa', async () => {
    const { commissionAmounts } = await import('@/lib/treasury/distributor-statement');
    const v = commissionAmounts({ currencyCode: 'MXN', subtotal: 500, net: 500, payEquivalent: null, payRateMissing: true });
    expect(v.currency).toBe('MXN');
    expect(v.stored).toBeNull();
    expect(v.rateMissing).toBe(true);
  });

  it('un equivalente en la misma moneda o con importes inválidos no se usa', async () => {
    const { commissionAmounts } = await import('@/lib/treasury/distributor-statement');
    const same = commissionAmounts({ currencyCode: 'USD', subtotal: 100, net: 100, payEquivalent: { currencyCode: 'USD', subtotal: 100, net: 100, rate: 1 } });
    expect(same.stored).toBeNull();
    expect(same.currency).toBe('USD');
    const bad = commissionAmounts({
      currencyCode: 'MXN',
      subtotal: 100,
      net: 100,
      payEquivalent: { currencyCode: 'USD', subtotal: Number.NaN, net: Number.NaN, rate: 18 },
    });
    expect(bad.currency).toBe('MXN');
    expect(bad.net).toBe(100);
  });

  it('el tipo de cambio se lee con dos a cuatro decimales', async () => {
    const { exchangeRateLabel } = await import('@/lib/treasury/distributor-statement');
    expect(exchangeRateLabel(18.82707333)).toBe('18.8271');
    expect(exchangeRateLabel(18.5)).toBe('18.50');
    expect(exchangeRateLabel(0)).toBe('—');
    expect(exchangeRateLabel(null)).toBe('—');
  });
});
