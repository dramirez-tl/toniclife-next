// order-manual-payment.ts - Registrar a mano el pago de un pedido en línea (mig 225).
// Espejo de los DTOs del API (GET / POST /orders/:id/manual-payment).

/** Cómo va en Stripe el pago que el cliente dejó a medias. */
export type OrderStripeState = 'none' | 'open' | 'expired' | 'voucher' | 'paid' | 'unknown';

export interface OrderManualPaymentState {
  orderId: string;
  orderNumber: string;
  /** Total del pedido: el importe que se registra. */
  total: number;
  currencyCode: string;
  /** ¿Se puede registrar un pago en este pedido? */
  allowed: boolean;
  blockCode: string | null;
  /** Por qué no se permite. */
  blockMessage: string | null;
  stripeState: OrderStripeState;
  /** Lo que va a pasar al registrar, en frases. */
  effects: string[];
  /** Formas de pago que se pueden registrar. */
  methods: { code: string; label: string }[];
  referenceMaxLength: number;
  notesMaxLength: number;
  /** El usuario tiene permiso para registrarlo. */
  canRegister: boolean;
}

export interface RegisterOrderManualPaymentInput {
  paymentMethod: string;
  amount: number;
  reference?: string;
  notes?: string;
}

export interface OrderManualPaymentResult {
  orderId: string;
  orderNumber: string;
  status: string;
  paymentId: string;
  /** La liga de tarjeta (o la ficha de OXXO) quedó cerrada, o no había nada que cerrar. */
  sessionClosed: boolean;
  warnings: string[];
}
