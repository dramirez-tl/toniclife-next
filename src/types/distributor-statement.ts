// distributor-statement.ts — Estado de cuenta del distribuidor (Tesorería, 7-dic-2026).
// Backend: GET /mlm/statements/:customerId  (permiso commissions:validate).
//
// Etapa 1 = SOLO CONSULTA: lo que el sistema tiene registrado de un distribuidor
// (comisiones por periodo, bonos de inscripción y bono CEDEA) con su pago y su
// comprobante. Los totales por moneda los calcula el API: aquí no se recalcula dinero.

/** Comprobante fiscal ligado a un pago: recibo de nómina de la empresa o CFDI del distribuidor. */
export interface StatementReceipt {
  invoiceId: string;
  kind: 'payroll' | 'received_cfdi';
  /** Estatus del comprobante tal como lo guarda facturación (stamped, error, pending…). */
  status: string;
  uuid: string | null;
  stampedAt: string | null;
  error: string | null;
}

export interface StatementCustomer {
  id: string;
  customerNumber: string;
  countryCode: string | null;
  currencyCode: string;
  /** Régimen fiscal de comisión asignado (commission_tax_regimes.code) o null. */
  commissionRegime: string | null;
  /** Tiene lo necesario para timbrarle un recibo de nómina. */
  payrollReady: boolean;
  /** Qué le falta para el recibo (texto del API). */
  payrollMissing: string[];
}

/** Totales EN UNA moneda (nunca se mezclan monedas). */
export interface StatementTotals {
  currencyCode: string;
  earned: number;
  paid: number;
  pending: number;
  /** Bonos apartados (patrocinador sin régimen fiscal). */
  held: number;
}

export type StatementCommissionStatus = 'calculated' | 'approved' | 'paid' | 'cancelled';
/**
 * Cajón de la comisión en el estado de cuenta:
 *  - `estimate`  → periodo todavía abierto: es un estimado y NO entra en los totales.
 *  - `pending`   → periodo cerrado, sin pagar.
 *  - `paid`      → pagada.
 *  - `cancelled` → cancelada.
 */
export type StatementCommissionBucket = 'estimate' | 'pending' | 'paid' | 'cancelled';

export interface StatementCommission {
  commissionId: string;
  periodId: string;
  periodNumber: number;
  periodName: string;
  periodClosed: boolean;
  commissionType: string;
  taxRegime: string | null;
  currencyCode: string;
  subtotal: number;
  isr: number;
  iva: number;
  ivaWithholding: number;
  resico: number;
  net: number;
  status: StatementCommissionStatus;
  bucket: StatementCommissionBucket;
  /** `legacy` = importada del sistema anterior (periodos hasta septiembre 2026). */
  source: 'legacy' | 'v2';
  paidAt: string | null;
  paidReference: string | null;
  paymentMethod: string | null;
  paidAmount: number | null;
  /** Moneda e importe con que se dispersó, cuando fue distinta a la de la comisión. */
  payoutCurrencyCode: string | null;
  payoutAmount: number | null;
  /** Retención por convenio con la empresa aplicada a este pago. */
  companyWithheld: number;
  /**
   * La misma comisión en la MONEDA DE PAGO del distribuidor (la de Tesorería › Comisiones). Solo llega cuando la
   * moneda guardada es otra y hay tipo de cambio del periodo; `rate` = pesos por 1 unidad de la moneda de pago.
   */
  payEquivalent?: { currencyCode: string; subtotal: number; net: number; rate: number } | null;
  /** La comisión está en otra moneda que la de pago y NO hay tipo de cambio del periodo para convertirla. */
  payRateMissing?: boolean;
  /** Depósito registrado para su recibo de nómina (Tesorería › Comisiones › Pagos y recibos). */
  receiptPayment: {
    paymentId: string;
    paidAt: string;
    reference: string | null;
    subtotal: number;
    isr: number;
    total: number;
  } | null;
  receipt: StatementReceipt | null;
}

export type StatementKitBonusStatus = 'pending' | 'held' | 'paid' | 'excluded';

export interface StatementKitBonusItem {
  itemId: string;
  /** Número de distribuidor del inscrito. */
  buyerNumber: string;
  kitCode: string;
  kitType: string | null;
  purchaseDate: string;
  documentNumber: string | null;
  subtotal: number;
  net: number;
}

/** Bonos de inscripción agrupados como los paga Tesorería: por semana (pendientes) o por fecha de pago. */
export interface StatementKitBonusGroup {
  key: string;
  weekStart: string | null;
  weekEnd: string | null;
  status: StatementKitBonusStatus;
  /** Por qué está apartado (REGIME_MISSING) o null. */
  holdReason: string | null;
  /** El mismo motivo en palabras, listo para mostrar (lo arma el API). */
  holdMessage?: string | null;
  currencyCode: string;
  regime: string;
  bonuses: number;
  subtotal: number;
  isr: number;
  iva: number;
  ivaWithholding: number;
  resico: number;
  net: number;
  paidAt: string | null;
  paymentReference: string | null;
  paymentIds: string[];
  receipt: StatementReceipt | null;
  items: StatementKitBonusItem[];
}

export interface StatementCedeaBonus {
  paymentId: string;
  branchCode: string | null;
  branchName: string | null;
  periodNumber: number | null;
  periodName: string | null;
  currencyCode: string;
  subtotal: number;
  isr: number;
  net: number;
  paidAt: string | null;
  reference: string | null;
  receipt: StatementReceipt | null;
}

export interface DistributorStatement {
  customer: StatementCustomer;
  generatedAt: string;
  /** Rango de fechas de compra de kits que cubre la sección de bonos. */
  bonusRange: { from: string; to: string };
  totals: StatementTotals[];
  commissions: StatementCommission[];
  kitBonuses: StatementKitBonusGroup[];
  /** Kits de sus inscritos que hoy no generan bono (kit sin regla de bono o sin tipo de cambio): no se listan arriba. */
  kitBonusesWithoutAmount?: number;
  cedeaBonuses: StatementCedeaBonus[];
  /** Etapa 2 (movimientos manuales): llega vacío. */
  manualEntries: unknown[];
  /** Etapa 3 (timbrado libre): llega vacío. */
  freeReceipts: unknown[];
}

export interface DistributorStatementQuery {
  bonusFrom?: string;
  bonusTo?: string;
}
