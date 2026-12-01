import { describe, expect, it } from 'vitest';
import {
  initialManualPaymentDraft,
  manualPaymentDoneMessage,
  manualPaymentDraftError,
  manualPaymentInput,
  manualPaymentMoney,
  showRegisterPayment,
} from './order-manual-payment';

const state = {
  total: 168,
  currencyCode: 'USD',
  methods: [
    { code: 'bank_transfer', label: 'Transferencia' },
    { code: 'terminal_credit_card', label: 'Tarjeta de crédito (terminal de la sucursal)' },
    { code: 'cash', label: 'Efectivo' },
  ],
};

describe('cuándo se ofrece «Registrar pago»', () => {
  it('solo en un pedido pendiente y con permiso', () => {
    expect(showRegisterPayment('pending', { canRegister: true })).toBe(true);
    expect(showRegisterPayment('pending', { canRegister: false })).toBe(false);
    expect(showRegisterPayment('confirmed', { canRegister: true })).toBe(false);
    expect(showRegisterPayment('cancelled', { canRegister: true })).toBe(false);
    // Servidor sin la función (la consulta falla): no se ofrece.
    expect(showRegisterPayment('pending', undefined)).toBe(false);
  });
});

describe('la captura', () => {
  it('empieza con el total del pedido ya escrito', () => {
    expect(initialManualPaymentDraft(state)).toEqual({ method: '', amount: '168.00', reference: '', notes: '' });
  });

  it('pide la forma de pago y que el importe sea exactamente el total', () => {
    const draft = initialManualPaymentDraft(state);
    expect(manualPaymentDraftError(draft, state)).toBe('Elige la forma de pago con que pagó el cliente.');
    expect(manualPaymentDraftError({ ...draft, method: 'credit_card' }, state)).toContain('Elige la forma de pago');
    const ok = { ...draft, method: 'bank_transfer' };
    expect(manualPaymentDraftError(ok, state)).toBeNull();
    expect(manualPaymentDraftError({ ...ok, amount: '$168' }, state)).toBeNull();
    expect(manualPaymentDraftError({ ...ok, amount: '' }, state)).toBe('Escribe el importe recibido.');
    expect(manualPaymentDraftError({ ...ok, amount: '160' }, state)).toBe(
      'El importe debe ser exactamente el total del pedido: $168.00 USD. No se registran pagos parciales.',
    );
    expect(manualPaymentDraftError({ ...ok, amount: '168.01' }, state)).toContain('exactamente el total');
  });

  it('manda el total, la forma de pago y solo los textos que se escribieron', () => {
    expect(
      manualPaymentInput({ method: 'cash', amount: '168', reference: '  ', notes: '' }, state),
    ).toEqual({ paymentMethod: 'cash', amount: 168 });
    expect(
      manualPaymentInput(
        { method: 'terminal_credit_card', amount: '168.00', reference: ' 633500  972453 ', notes: ' Cobrado en la terminal ' },
        state,
      ),
    ).toEqual({
      paymentMethod: 'terminal_credit_card',
      amount: 168,
      reference: '633500 972453',
      notes: 'Cobrado en la terminal',
    });
  });

  it('textos', () => {
    expect(manualPaymentMoney(1024.5, 'MXN')).toBe('$1,024.50 MXN');
    expect(
      manualPaymentDoneMessage({
        orderId: 'o',
        orderNumber: 'TL2611300119',
        status: 'confirmed',
        paymentId: 'p',
        sessionClosed: true,
        warnings: [],
      }),
    ).toBe('Pago registrado: el pedido TL2611300119 quedó pagado y confirmado, listo para surtirse.');
  });
});
