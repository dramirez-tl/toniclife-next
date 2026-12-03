// commission-receipts.ts - Pagos de comisiones depositados fuera de los lotes y
// su recibo de nómina. Espejo del API (/billing/commission-receipts, mig 220).

export type CommissionVoucherStatus = 'not_stamped' | 'in_progress' | 'error' | 'stamped' | 'cancelled';

export interface CommissionReceiptPeriod {
  id: string;
  periodNumber: number;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
}

export interface CommissionReceiptPayment {
  id: string;
  /** Día del depósito (YYYY-MM-DD). */
  paidAt: string;
  reference: string | null;
  /** Importes congelados al registrar el pago. */
  subtotal: number;
  isr: number;
  total: number;
}

export interface CommissionReceiptVoucher {
  status: CommissionVoucherStatus;
  invoiceId: string | null;
  uuid: string | null;
  stampedAt: string | null;
  /** Último rechazo del SAT o del PAC. */
  error: string | null;
  /** Datos del distribuidor que faltan para timbrar (vacío = listo). */
  issues: string[];
}

/** Una comisión del periodo en régimen ASIMILADOS, con su pago y su recibo. */
export interface CommissionReceiptRow {
  commissionId: string;
  customerId: string;
  customerNumber: string | null;
  customerName: string;
  /**
   * Etapa en el flujo de dispersión ('calculated' | 'approved' | 'paid'…).
   * 'paid' = ya cuenta como pagada en el embudo y en el panel del distribuidor.
   * Ausente si el servidor aún no la manda.
   */
  commissionStatus?: string;
  /** Lo calculado por el motor. */
  subtotal: number;
  isr: number;
  total: number;
  /** null = sin pago registrado. */
  payment: CommissionReceiptPayment | null;
  voucher: CommissionReceiptVoucher | null;
}

export interface CommissionReceiptsList {
  period: CommissionReceiptPeriod;
  summary: {
    commissions: number;
    registered: number;
    stamped: number;
    pendingStamp: number;
    missingData: number;
    errors: number;
    registeredSubtotal: number;
    registeredIsr: number;
    registeredTotal: number;
  };
  rows: CommissionReceiptRow[];
}

// ---------------- Registro de pagos (uno por uno y desde Excel) ----------------

/** Qué pasó (o pasaría) con un renglón al registrar su pago. */
export type CommissionPaymentItemStatus =
  | 'ok'
  | 'not_found'
  | 'duplicate'
  | 'already_registered'
  | 'cancelled'
  | 'not_asimilados'
  | 'not_mxn'
  | 'no_amount'
  | 'amount_mismatch'
  | 'bad_date';

export interface CommissionPaymentResultRow {
  customerNumber: string;
  /** Nombre del distribuidor; null si el ID no tiene comisión en el periodo. */
  customerName?: string | null;
  /** Renglón del Excel (solo en la carga masiva). */
  row?: number;
  status: CommissionPaymentItemStatus;
  /** Por qué no se registra (null cuando sí). */
  message: string | null;
  paidAt: string;
  /** Importes calculados por el sistema (los que se guardan). */
  subtotal: number;
  isr: number;
  total: number;
  /** Id del pago cuando quedó registrado. */
  paymentId: string | null;
}

export interface CommissionPaymentsResult {
  /** false = fue solo vista previa. */
  applied: boolean;
  period: CommissionReceiptPeriod;
  summary: {
    received: number;
    ok: number;
    registered: number;
    rejected: number;
    subtotal: number;
    isr: number;
    total: number;
  };
  rows: CommissionPaymentResultRow[];
}

/** Un depósito a registrar. Los importes NO se capturan: se guardan los del sistema. */
export interface CommissionPaymentItem {
  customerNumber: string;
  /** Día del depósito (YYYY-MM-DD). */
  paidAt: string;
  reference?: string;
}

/** Texto del encabezado que se tomó para cada dato del Excel (null = no viene). */
export interface CommissionImportColumns {
  id: string;
  paidAt: string | null;
  subtotal: string | null;
  isr: string | null;
  net: string | null;
  reference: string | null;
}

export interface CommissionPaymentsImportFile {
  name: string;
  sheet: string;
  sheets: string[];
  /** 0 = la hoja no trae encabezado reconocible. */
  headerRow: number;
  columns: CommissionImportColumns;
  /** Renglones con ID que se leyeron. */
  read: number;
  /** Renglones con algo en la columna del ID que no es un número de distribuidor. */
  invalid: { row: number; reason: string }[];
}

export interface CommissionPaymentsImportResult extends CommissionPaymentsResult {
  file: CommissionPaymentsImportFile;
}

export interface ImportCommissionPaymentsPayload {
  periodNumber: number;
  file: File;
  sheet?: string;
  /** Fecha del depósito para los renglones que no traen la suya. */
  paidAt?: string;
  reference?: string;
  /** true = registra; sin él solo vista previa. */
  apply?: boolean;
  /** Cuántos dijo la vista previa que se registrarían (obligatorio al aplicar). */
  expectedOk?: number;
}

/** Resultado de un intento de timbrado. */
export interface CommissionReceiptStampResult {
  invoiceId: string;
  /** invoices.provider_status tras el intento (stamped | sent | error | stamping…). */
  status: string;
  uuid: string | null;
  error: string | null;
}
