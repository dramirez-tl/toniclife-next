// order-manual-payment.ts - Reglas puras (sin red ni React) de «Registrar pago» en la ficha de un
// pedido en línea: cuándo se ofrece el botón, cuándo la captura alcanza y los textos. El API vuelve
// a validar todo (y además consulta a Stripe).

import { parsePartAmount } from '@/lib/pos/payment-changes';
import type {
  OrderManualPaymentResult,
  OrderManualPaymentState,
  RegisterOrderManualPaymentInput,
} from '@/types/order-manual-payment';

export interface ManualPaymentDraft {
  method: string;
  amount: string;
  reference: string;
  notes: string;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** $168.00 USD */
export const manualPaymentMoney = (amount: number, currencyCode: string): string =>
  `$${amount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currencyCode}`;

/** El botón solo se ofrece en un pedido pendiente de pago y a quien tiene el permiso. */
export function showRegisterPayment(
  orderStatus: string | null | undefined,
  state: Pick<OrderManualPaymentState, 'canRegister'> | null | undefined,
): boolean {
  return orderStatus === 'pending' && !!state?.canRegister;
}

/** Con qué empieza la captura: el total del pedido ya escrito. */
export function initialManualPaymentDraft(state: Pick<OrderManualPaymentState, 'total'>): ManualPaymentDraft {
  return { method: '', amount: state.total.toFixed(2), reference: '', notes: '' };
}

/** Lo primero que falta en la captura; null si ya se puede registrar. */
export function manualPaymentDraftError(
  draft: ManualPaymentDraft,
  state: Pick<OrderManualPaymentState, 'total' | 'currencyCode' | 'methods'>,
): string | null {
  if (!draft.method || !state.methods.some((m) => m.code === draft.method)) {
    return 'Elige la forma de pago con que pagó el cliente.';
  }
  const amount = parsePartAmount(draft.amount);
  if (amount === null) return 'Escribe el importe recibido.';
  if (amount !== round2(state.total)) {
    return `El importe debe ser exactamente el total del pedido: ${manualPaymentMoney(round2(state.total), state.currencyCode)}. No se registran pagos parciales.`;
  }
  return null;
}

/** Lo que se manda al API (textos limpios; lo vacío no viaja). */
export function manualPaymentInput(
  draft: ManualPaymentDraft,
  state: Pick<OrderManualPaymentState, 'total'>,
): RegisterOrderManualPaymentInput {
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const reference = clean(draft.reference);
  const notes = clean(draft.notes);
  return {
    paymentMethod: draft.method,
    amount: round2(state.total),
    ...(reference ? { reference } : {}),
    ...(notes ? { notes } : {}),
  };
}

/** Mensaje al terminar de registrar. */
export function manualPaymentDoneMessage(result: OrderManualPaymentResult): string {
  return `Pago registrado: el pedido ${result.orderNumber} quedó pagado y confirmado, listo para surtirse.`;
}
