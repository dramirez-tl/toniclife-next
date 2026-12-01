import { describe, expect, it } from 'vitest';
import {
  PAYMENT_EDIT_OPTIONS,
  PAYMENT_PART_OPTIONS,
  bulkFailures,
  bulkSummary,
  canCorrectPaymentMethod,
  canSavePaymentChange,
  cleanReason,
  describeParts,
  encodePaymentParts,
  fillMissing,
  fiscalFollowUp,
  initialSplitRows,
  parsePartAmount,
  paymentChangeSummary,
  reasonIsEnough,
  reasonMissing,
  sameComposition,
  splitDraftState,
} from './payment-changes';
import type { PaymentBulkResult, PaymentChangePreview } from '@/types/payment-changes';

const preview = (over: Partial<PaymentChangePreview> = {}): PaymentChangePreview => ({
  saleId: 's-1',
  saleNumber: '143-20261125-0026',
  branchName: 'Puebla 11 Norte TL',
  saleDate: '2026-11-25',
  currentMethod: 'cash',
  currentPayments: [{ method: 'cash', label: 'Efectivo', amount: 1071 }],
  targetMethod: 'card',
  headerMethodAfter: 'card',
  allowed: true,
  blockCode: null,
  blockMessage: null,
  effects: ['$1,071.00 pasan de Efectivo a Tarjeta.'],
  fiscalAction: 'none',
  invoiceFolio: null,
  reasonMinLength: 10,
  history: [],
  ...over,
});

describe('quién ve el lápiz', () => {
  it('Operaciones lo ve por el permiso; sin él, no', () => {
    expect(canCorrectPaymentMethod(['operaciones'], ['pos:manage', 'pos:payment_method'])).toBe(true);
    expect(canCorrectPaymentMethod(['operaciones'], ['pos:manage'])).toBe(false);
  });

  it('administración y Contabilidad lo siguen viendo por su rol', () => {
    expect(canCorrectPaymentMethod(['contabilidad'], [])).toBe(true);
    expect(canCorrectPaymentMethod(['super_admin'], [])).toBe(true);
    expect(canCorrectPaymentMethod(['administrador'], [])).toBe(true);
    expect(canCorrectPaymentMethod(['call_center'], [])).toBe(false);
    expect(canCorrectPaymentMethod(null, undefined)).toBe(false);
  });
});

describe('métodos que se pueden elegir', () => {
  it('"Mixto" no es un método de toda la venta ni la forma de pago de un cobro: abre el reparto', () => {
    expect(PAYMENT_EDIT_OPTIONS.some((o) => o.value === 'mixed')).toBe(false);
    expect(PAYMENT_EDIT_OPTIONS.some((o) => o.value === 'cash')).toBe(true);
    expect(PAYMENT_PART_OPTIONS.some((o) => o.value === 'mixed')).toBe(false);
    expect(PAYMENT_PART_OPTIONS.some((o) => o.value === 'card')).toBe(true);
  });
});

describe('motivo', () => {
  it('cuenta sin espacios de sobra', () => {
    expect(cleanReason('  pagó   con\ntarjeta ')).toBe('pagó con tarjeta');
    expect(reasonIsEnough('pagó con tarjeta')).toBe(true);
    expect(reasonIsEnough('   corto      ')).toBe(false);
    expect(reasonMissing('corto')).toBe(5);
    expect(reasonMissing('pagó con tarjeta')).toBe(0);
  });
});

describe('cuándo se puede guardar', () => {
  it('con la revisión, el cambio permitido y el motivo', () => {
    expect(canSavePaymentChange(preview(), 'pagó con tarjeta')).toBe(true);
  });

  it('sin revisión, sin motivo o con el cambio bloqueado, no', () => {
    expect(canSavePaymentChange(null, 'pagó con tarjeta')).toBe(false);
    expect(canSavePaymentChange(preview(), 'corto')).toBe(false);
    expect(canSavePaymentChange(preview({ allowed: false, blockMessage: 'Es de otro mes' }), 'pagó con tarjeta')).toBe(
      false,
    );
  });
});

describe('lo que queda por hacer con la factura', () => {
  it('lo dice según el caso', () => {
    expect(fiscalFollowUp('none', null)).toBe('');
    expect(fiscalFollowUp('reissue_global', 'F-26010062')).toBe(
      'La factura global F-26010062 quedó por reexpedir: avisa a Contabilidad.',
    );
    expect(fiscalFollowUp('replace_nominative', null)).toBe(
      'La factura del cliente quedó por sustituir: avisa a Contabilidad.',
    );
  });
});

describe('corrección en bloque', () => {
  const result: PaymentBulkResult = {
    results: [
      { saleId: 'a', saleNumber: 'A-1', ok: true, paymentMethod: 'card', message: null, fiscalAction: 'none' },
      { saleId: 'b', saleNumber: 'A-2', ok: true, paymentMethod: 'card', message: null, fiscalAction: 'reissue_global' },
      { saleId: 'c', saleNumber: null, ok: false, paymentMethod: null, message: 'tiene pago mixto', fiscalAction: 'none' },
    ],
    changed: 2,
    failed: 1,
    pendingInvoices: 1,
  };

  it('resume cuántos se movieron y cuántos dejaron factura por corregir', () => {
    expect(bulkSummary(result, 'Tarjeta')).toBe('2 tickets pasaron a Tarjeta; 1 dejó una factura por corregir');
    expect(bulkSummary({ ...result, changed: 1, pendingInvoices: 0 }, 'Efectivo')).toBe('1 ticket pasó a Efectivo');
  });

  it('lista los que no se pudieron con su folio y su motivo', () => {
    expect(bulkFailures(result, (id) => `folio-${id}`)).toEqual(['folio-c: tiene pago mixto']);
  });
});

describe('"Mixto": repartir el cobro', () => {
  it('lee importes como se escriben y rechaza lo que no es un importe', () => {
    expect(parsePartAmount('1024.5')).toBe(1024.5);
    expect(parsePartAmount(' $1,024.50 ')).toBe(1024.5);
    expect(parsePartAmount('12,345,678.9')).toBe(12345678.9);
    expect(parsePartAmount('600')).toBe(600);
    for (const bad of ['', '0', '0.00', '-5', 'abc', '10.123', '1024,50', '1,02', '1.2.3', '.5']) {
      expect(parsePartAmount(bad)).toBeNull();
    }
  });

  it('empieza con el método de la venta y todo lo cobrado, más un renglón en blanco', () => {
    expect(
      initialSplitRows({
        currentMethod: 'cash',
        currentPayments: [{ method: 'cash', label: 'Efectivo', amount: 2024 }],
        paidTotal: 2024,
      }),
    ).toEqual([
      { method: 'cash', amount: '2024.00' },
      { method: '', amount: '' },
    ]);
  });

  it('si la venta ya era mixta empieza con sus cobros (los de la misma forma, sumados)', () => {
    expect(
      initialSplitRows({
        currentMethod: 'mixed',
        currentPayments: [
          { method: 'card', label: 'Tarjeta', amount: 300 },
          { method: 'cash', label: 'Efectivo', amount: 32 },
          { method: 'card', label: 'Tarjeta', amount: 271.5 },
        ],
        paidTotal: 603.5,
      }),
    ).toEqual([
      { method: 'card', amount: '571.50' },
      { method: 'cash', amount: '32.00' },
    ]);
    // Dos cobros de la misma forma: queda un renglón con la suma y otro en blanco.
    expect(
      initialSplitRows({
        currentMethod: 'mixed',
        currentPayments: [
          { method: 'card', label: 'Tarjeta', amount: 300 },
          { method: 'card', label: 'Tarjeta', amount: 271.5 },
        ],
        paidTotal: 571.5,
      }),
    ).toEqual([
      { method: 'card', amount: '571.50' },
      { method: '', amount: '' },
    ]);
  });

  it('dice cuánto va capturado y cuánto falta o sobra', () => {
    const rows = [
      { method: 'cash', amount: '1000' },
      { method: 'card', amount: '' },
    ];
    expect(splitDraftState(rows, 2024)).toMatchObject({
      parts: [{ method: 'cash', amount: 1000 }],
      captured: 1000,
      missing: 1024,
      error: 'Escribe el importe de Tarjeta.',
      complete: false,
    });
    const done = splitDraftState(
      [
        { method: 'cash', amount: '1,000.00' },
        { method: 'card', amount: '1024' },
        { method: '', amount: '' },
      ],
      2024,
    );
    expect(done).toEqual({
      parts: [
        { method: 'cash', amount: 1000 },
        { method: 'card', amount: 1024 },
      ],
      captured: 2024,
      missing: 0,
      error: null,
      complete: true,
    });
    expect(
      splitDraftState(
        [
          { method: 'cash', amount: '1000' },
          { method: 'card', amount: '1100' },
        ],
        2024,
      ),
    ).toMatchObject({ missing: -76, error: null, complete: false });
    // Sin residuos de centavos.
    expect(
      splitDraftState(
        [
          { method: 'cash', amount: '0.10' },
          { method: 'card', amount: '0.20' },
        ],
        0.3,
      ).complete,
    ).toBe(true);
  });

  it('avisa lo que está mal capturado', () => {
    expect(splitDraftState([{ method: '', amount: '500' }], 500).error).toBe('Elige la forma de pago de cada importe.');
    expect(
      splitDraftState(
        [
          { method: 'card', amount: '300' },
          { method: 'card', amount: '200' },
        ],
        500,
      ).error,
    ).toContain('Tarjeta está repetida');
    expect(splitDraftState([{ method: 'cash', amount: '12,5' }], 500).error).toBe('El importe de Efectivo no es válido.');
    expect(splitDraftState([{ method: '', amount: '' }], 500)).toMatchObject({
      error: 'Captura las formas de pago y sus importes.',
      complete: false,
    });
    // Una venta sin importe cobrado nunca queda lista.
    expect(splitDraftState([{ method: 'cash', amount: '10' }], 0).complete).toBe(false);
  });

  it('"Poner lo que falta" llena el último renglón sin importe', () => {
    const rows = [
      { method: 'cash', amount: '1000' },
      { method: 'card', amount: '' },
    ];
    expect(fillMissing(rows, 2024)).toEqual([
      { method: 'cash', amount: '1000' },
      { method: 'card', amount: '1024.00' },
    ]);
    // Ya cuadra, sobra o no hay renglón sin importe: no hay nada que poner.
    expect(fillMissing([{ method: 'cash', amount: '2024' }, { method: '', amount: '' }], 2024)).toBeNull();
    expect(fillMissing([{ method: 'cash', amount: '3000' }, { method: 'card', amount: '' }], 2024)).toBeNull();
    expect(fillMissing([{ method: 'cash', amount: '1000' }], 2024)).toBeNull();
  });

  it('reconoce el reparto que la venta ya tiene, en cualquier orden', () => {
    const current = [
      { method: 'cash', amount: 500 },
      { method: 'card', amount: 571 },
    ];
    expect(
      sameComposition(
        [
          { method: 'card', amount: 571 },
          { method: 'cash', amount: 500 },
        ],
        current,
      ),
    ).toBe(true);
    expect(
      sameComposition(
        [
          { method: 'card', amount: 571.01 },
          { method: 'cash', amount: 499.99 },
        ],
        current,
      ),
    ).toBe(false);
    expect(sameComposition([{ method: 'card', amount: 1071 }], current)).toBe(false);
    expect(sameComposition([{ method: 'cash', amount: 2024 }], [{ method: 'cash', amount: 2024 }])).toBe(true);
  });

  it('manda el reparto con dos decimales y lo describe en una línea', () => {
    const parts = [
      { method: 'card', amount: 600 },
      { method: 'cash', amount: 424.5 },
    ];
    expect(encodePaymentParts(parts)).toBe('card:600.00,cash:424.50');
    expect(describeParts(parts)).toBe('Tarjeta $600.00 + Efectivo $424.50');
    expect(describeParts([{ method: 'deposit', amount: 10 }])).toBe('Depósito $10.00');
    expect(describeParts([{ method: 'card', label: 'T. Débito', amount: 10 }])).toBe('T. Débito $10.00');
  });

  it('el historial dice el reparto completo cuando hay varios cobros', () => {
    expect(
      paymentChangeSummary({
        previousLabel: 'Efectivo',
        newLabel: 'Mixto',
        previousPayments: [{ method: 'cash', label: 'Efectivo', amount: 2024 }],
        newPayments: [
          { method: 'cash', label: 'Efectivo', amount: 1000 },
          { method: 'card', label: 'Tarjeta', amount: 1024 },
        ],
      }),
    ).toBe('Efectivo $2,024.00 → Efectivo $1,000.00 + Tarjeta $1,024.00');
    // Un solo cobro antes y después (o un servidor que no manda los cobros): como siempre.
    expect(
      paymentChangeSummary({
        previousLabel: 'Efectivo',
        newLabel: 'Tarjeta',
        previousPayments: [{ method: 'cash', label: 'Efectivo', amount: 1071 }],
        newPayments: [{ method: 'card', label: 'Tarjeta', amount: 1071 }],
      }),
    ).toBe('Efectivo → Tarjeta');
    expect(paymentChangeSummary({ previousLabel: 'Efectivo', newLabel: 'Tarjeta' })).toBe('Efectivo → Tarjeta');
  });
});
