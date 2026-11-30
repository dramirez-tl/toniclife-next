import { describe, expect, it } from 'vitest';
import type { CedeaBranchEarnings, CedeaReceiptRow } from '@/types/cedea';
import {
  canRevertCedeaPayment,
  canStampCedeaReceipt,
  cedeaDraftKey,
  cedeaNoReceiptReason,
  cedeaPaymentDraftErrors,
  cedeaReceiptApplies,
  cedeaReceiptBucket,
  cedeaReceiptsByBranch,
  cedeaStampLabel,
  cedeaStampResultMessage,
  parseCedeaAmount,
} from './cedea-receipts';

const branch = (regime: string | null, currencyCode = 'MXN', withContract = true) =>
  ({
    currencyCode,
    contract: withContract ? { taxRegimeCode: regime } : null,
  }) as unknown as CedeaBranchEarnings;

const row = (voucher: Partial<CedeaReceiptRow['voucher']> = {}): CedeaReceiptRow => ({
  branchId: 'b-200',
  branchCode: '200',
  customerId: 'c-1',
  customerNumber: '88275',
  payment: {
    id: 'p-1',
    paidAt: '2026-11-10',
    reference: null,
    notes: null,
    subtotal: 262868.66,
    isr: 78145.61,
    total: 184723.05,
    calculatedSubtotal: 272688.29,
  },
  voucher: { status: 'not_stamped', invoiceId: null, uuid: null, folio: null, stampedAt: null, error: null, issues: [], ...voucher },
});

describe('a quién se le timbra el bono CEDEA', () => {
  it('solo contratos ASIMILADOS en pesos', () => {
    expect(cedeaReceiptApplies(branch('ASIMILADOS'))).toBe(true);
    expect(cedeaReceiptApplies(branch(' asimilados '))).toBe(true);
    expect(cedeaReceiptApplies(branch('FIC'))).toBe(false);
    expect(cedeaReceiptApplies(branch('ASIMILADOS', 'USD'))).toBe(false);
    expect(cedeaReceiptApplies(branch(null, 'MXN', false))).toBe(false);
  });

  it('dice por qué no lleva recibo', () => {
    expect(cedeaNoReceiptReason(branch('ASIMILADOS'))).toBeNull();
    expect(cedeaNoReceiptReason(branch(null, 'MXN', false))).toMatch(/contrato/);
    expect(cedeaNoReceiptReason(branch(null))).toMatch(/no tiene régimen/);
    expect(cedeaNoReceiptReason(branch('RESICO'))).toBe('Cobra como RESICO: el dueño emite su factura.');
    expect(cedeaNoReceiptReason(branch('SIN_IMPUESTO', 'USD'))).toBe('No lleva comprobante fiscal.');
    expect(cedeaNoReceiptReason(branch('ASIMILADOS', 'USD'))).toMatch(/en pesos/);
  });
});

describe('situación del pago y su recibo', () => {
  it('clasifica y decide qué se puede hacer', () => {
    expect(cedeaReceiptBucket(null)).toBe('unpaid');
    expect(canStampCedeaReceipt(null)).toBe(false);
    expect(canRevertCedeaPayment(null)).toBe(false);

    const ready = row();
    expect(cedeaReceiptBucket(ready)).toBe('ready');
    expect(canStampCedeaReceipt(ready)).toBe(true);
    expect(canRevertCedeaPayment(ready)).toBe(true);
    expect(cedeaStampLabel(ready)).toBe('Timbrar');

    const missing = row({ issues: ['Falta el RFC'] });
    expect(cedeaReceiptBucket(missing)).toBe('missing_data');
    expect(canStampCedeaReceipt(missing)).toBe(false);
    expect(canRevertCedeaPayment(missing)).toBe(true);

    const rejected = row({ status: 'error', error: 'CP no coincide' });
    expect(cedeaReceiptBucket(rejected)).toBe('rejected');
    expect(canStampCedeaReceipt(rejected)).toBe(true);
    expect(cedeaStampLabel(rejected)).toBe('Reintentar');
    // Rechazado y además con datos faltantes: primero se completan.
    expect(canStampCedeaReceipt(row({ status: 'error', issues: ['Falta la CURP'] }))).toBe(false);

    const stamped = row({ status: 'stamped', folio: 'N-10' });
    expect(cedeaReceiptBucket(stamped)).toBe('stamped');
    expect(canStampCedeaReceipt(stamped)).toBe(false);
    expect(canRevertCedeaPayment(stamped)).toBe(false);

    const inProgress = row({ status: 'in_progress' });
    expect(cedeaReceiptBucket(inProgress)).toBe('in_progress');
    expect(canStampCedeaReceipt(inProgress)).toBe(false);
    expect(canRevertCedeaPayment(inProgress)).toBe(false);
  });

  it('indexa los pagos por sucursal', () => {
    const map = cedeaReceiptsByBranch([row(), { ...row(), branchId: 'b-135', branchCode: '135' }]);
    expect(map.get('b-200')?.branchCode).toBe('200');
    expect(map.get('b-135')?.branchCode).toBe('135');
    expect(cedeaReceiptsByBranch(null).size).toBe(0);
  });
});

describe('captura del pago', () => {
  it('lee importes con signo de pesos, comas o espacios', () => {
    expect(parseCedeaAmount('$262,868.66')).toBe(262868.66);
    expect(parseCedeaAmount('262868.66')).toBe(262868.66);
    expect(parseCedeaAmount('2 177.5')).toBe(2177.5);
    expect(parseCedeaAmount('1000')).toBe(1000);
  });

  it('rechaza lo que no es un importe', () => {
    for (const bad of ['', '0', '-5', 'abc', '12.345', '1.2.3', '12,5a', null, undefined]) {
      expect(parseCedeaAmount(bad)).toBeNull();
    }
  });

  it('valida el borrador antes de pedir la vista previa', () => {
    const ctx = { today: '2026-11-30', periodEndDate: '2026-10-31', periodName: 'OCTUBRE 2026' };
    expect(cedeaPaymentDraftErrors({ amount: '', paidAt: '', reference: '' }, ctx)).toEqual({
      amount: 'Captura el bono que se depositó.',
      paidAt: 'Indica la fecha del depósito.',
    });
    expect(cedeaPaymentDraftErrors({ amount: '12.345', paidAt: '2026-12-01', reference: '' }, ctx)).toEqual({
      amount: 'Importe no válido: usa solo números y hasta dos decimales.',
      paidAt: 'La fecha de pago no puede ser posterior a hoy.',
    });
    expect(cedeaPaymentDraftErrors({ amount: '100', paidAt: '2026-10-31', reference: '' }, ctx).paidAt).toBe(
      'Debe ser posterior al cierre de OCTUBRE 2026.',
    );
    expect(cedeaPaymentDraftErrors({ amount: '2,177.54', paidAt: '2026-11-10', reference: '' }, ctx)).toEqual({});
  });

  it('la vista previa deja de valer si cambia el importe o la fecha, no la referencia', () => {
    const a = cedeaDraftKey({ amount: '2,177.54', paidAt: '2026-11-10', reference: '' });
    expect(cedeaDraftKey({ amount: '2177.54', paidAt: '2026-11-10', reference: 'CEDEA OCTUBRE' })).toBe(a);
    expect(cedeaDraftKey({ amount: '2177.55', paidAt: '2026-11-10', reference: '' })).not.toBe(a);
    expect(cedeaDraftKey({ amount: '2177.54', paidAt: '2026-11-11', reference: '' })).not.toBe(a);
  });
});

describe('aviso después de timbrar', () => {
  const base = { invoiceId: 'i-1', uuid: null, folio: null, error: null };
  it('timbrado, rechazado o en proceso', () => {
    expect(cedeaStampResultMessage({ ...base, status: 'stamped', folio: 'N-10' }, '200')).toEqual({
      tone: 'success',
      text: 'Recibo de nómina N-10 timbrado: bono CEDEA 200.',
    });
    expect(cedeaStampResultMessage({ ...base, status: 'stamped' }, '200').text).toBe(
      'Recibo de nómina timbrado: bono CEDEA 200.',
    );
    expect(cedeaStampResultMessage({ ...base, status: 'error', error: 'CP no coincide' }, '135')).toEqual({
      tone: 'error',
      text: 'El SAT rechazó el recibo del bono CEDEA 135: CP no coincide',
    });
    expect(cedeaStampResultMessage({ ...base, status: 'stamping' }, '135').tone).toBe('info');
  });
});
