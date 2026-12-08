// distributor-statement.ts — Estado de cuenta del distribuidor (Tesorería, 7-dic-2026).
// Backend: GET /mlm/statements/:customerId  (permiso commissions:validate).
//
// Etapa 1 = SOLO CONSULTA: lo que el sistema tiene registrado de un distribuidor
// (comisiones por periodo, bonos de inscripción y bono CEDEA) con su pago y su
// comprobante. Los totales por moneda los calcula el API: aquí no se recalcula dinero.
//
// Etapa 2 = MOVIMIENTOS MANUALES (adeudo anterior, pago hecho por fuera, ajustes) y
// Etapa 3 = RECIBO LIBRE («timbrado libre»: recibo de nómina por un importe capturado,
// con ISR calculado o capturado, que puede cubrir comisiones, bonos o adeudos).
// Backend: POST /mlm/statements/:customerId/entries[/:entryId/revert],
// POST /mlm/statements/:customerId/free-receipts[/preview] y
// POST|GET /mlm/statements/free-receipts/:receiptId/(stamp|revert|pdf|xml).
// Necesitan la migración 228: mientras no esté aplicada el API responde
// `capabilities.migrationPending = true` y 409 MIGRATION_PENDING en cada escritura.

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
  /** Recibo libre vivo que cubre esta comisión (su depósito y su recibo se manejan desde ese recibo libre). */
  freeReceiptId?: string | null;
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
  /** Recibo libre vivo que cubre TODO el grupo (null si solo cubre una parte o ninguna). */
  freeReceiptId?: string | null;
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

/** Lo que la sesión puede hacer en el estado de cuenta. */
export interface StatementCapabilities {
  /** Puede capturar movimientos y recibos libres (permiso de Tesorería). */
  canWrite: boolean;
  /** El timbrado libre está encendido (lo enciende Sistemas cuando Contabilidad lo autoriza). */
  freeReceiptsEnabled: boolean;
  /** Falta aplicar la migración 228: las listas llegan vacías y las escrituras responden 409. */
  migrationPending: boolean;
}

export type StatementEntryType = 'debt' | 'payment' | 'adjustment_credit' | 'adjustment_debit';
export type StatementConcept = 'commission' | 'kit_bonus' | 'rank_bonus' | 'cedea_bonus' | 'other';

/** Movimiento capturado a mano por Tesorería. El importe siempre es positivo: el signo lo da el tipo. */
export interface StatementManualEntry {
  entryId: string;
  entryType: StatementEntryType;
  concept: StatementConcept;
  periodId: string | null;
  periodName: string | null;
  /** YYYY-MM-DD */
  entryDate: string;
  currencyCode: string;
  amount: number;
  reference: string | null;
  notes: string;
  createdAt: string;
  createdByName: string | null;
  revertedAt: string | null;
  revertReason: string | null;
  revertedByName: string | null;
  /** Recibo libre VIVO que cubre este adeudo (solo los adeudos se cubren). */
  freeReceiptId: string | null;
}

export type FreeReceiptIsrMode = 'calculated' | 'captured';
export type FreeReceiptCoverKind = 'commission' | 'kit_bonus' | 'manual_entry';

export interface StatementFreeReceiptCover {
  kind: FreeReceiptCoverKind;
  /** commissionId, itemId de la línea del kit o entryId, según `kind`. */
  id: string;
  label: string;
  amount: number;
}

/** Recibo libre: recibo de nómina (asimilados, pesos) por un importe capturado a mano. */
export interface StatementFreeReceipt {
  receiptId: string;
  concept: StatementConcept;
  description: string;
  periodId: string | null;
  periodName: string | null;
  periodStart: string;
  periodEnd: string;
  currencyCode: string;
  subtotal: number;
  isr: number;
  total: number;
  isrMode: FreeReceiptIsrMode;
  /** ISR que da la tarifa sobre el subtotal (referencia). */
  calculatedIsr: number;
  /** YYYY-MM-DD */
  paidAt: string;
  reference: string | null;
  notes: string;
  createdAt: string;
  createdByName: string | null;
  revertedAt: string | null;
  revertReason: string | null;
  revertedByName: string | null;
  receipt: StatementReceipt | null;
  covers: StatementFreeReceiptCover[];
}

// ── Peticiones de las etapas 2 y 3 ───────────────────────────────────────────

export interface CreateStatementEntryInput {
  entryType: StatementEntryType;
  concept: StatementConcept;
  periodId?: string | null;
  entryDate: string;
  currencyCode?: string | null;
  amount: number;
  reference?: string | null;
  notes: string;
}

export interface FreeReceiptCoversInput {
  commissionIds?: string[];
  kitBonusItemIds?: string[];
  entryIds?: string[];
}

export interface FreeReceiptInput {
  concept: StatementConcept;
  description: string;
  periodId?: string | null;
  periodStart: string;
  periodEnd: string;
  subtotal: number;
  isrMode: FreeReceiptIsrMode;
  /** Obligatorio cuando `isrMode` es `captured`. */
  isr?: number;
  paidAt: string;
  reference?: string | null;
  notes: string;
  covers?: FreeReceiptCoversInput;
  bonusFrom?: string;
  bonusTo?: string;
}

export interface FreeReceiptIssue {
  code: string;
  message: string;
}

export interface FreeReceiptPreviewCover {
  kind: FreeReceiptCoverKind;
  id: string;
  label: string;
  subtotal: number | null;
  isr: number | null;
  amount: number;
}

/**
 * De dónde sale el ISR de la tarifa mensual de asimilados para un subtotal (lo calcula el servidor).
 * `rule`: `bracket` = el subtotal cae en el renglón · `above_top` = rebasa el último renglón y se usa ese ·
 * `floor` = hueco en la tarifa, se usa el inmediato inferior · `below_first` / `none` = sin ISR.
 */
export interface FreeReceiptIsrCalculation {
  subtotal: number;
  isr: number;
  /** subtotal − isr */
  total: number;
  rule: 'bracket' | 'above_top' | 'floor' | 'below_first' | 'none';
  /** Renglón aplicado; null si no hay ISR. `upperLimit` null = «en adelante». */
  bracket: {
    lowerLimit: number;
    upperLimit: number | null;
    fixedQuota: number;
    /** Tasa sobre el excedente como fracción (0.1088 = 10.88 %). */
    marginalRate: number;
  } | null;
  /** subtotal − límite inferior */
  excess: number;
  /** Lo que aporta el excedente: isr − cuota fija */
  marginalTax: number;
}

/** Vista previa del recibo libre: lo calcula el servidor, no escribe nada. */
export interface FreeReceiptPreview {
  /** El timbrado libre está encendido. */
  enabled: boolean;
  /** Se puede registrar tal cual (sin errores y encendido). */
  canCreate: boolean;
  concept: StatementConcept;
  description: string;
  periodId: string | null;
  periodName: string | null;
  periodStart: string;
  periodEnd: string;
  currencyCode: string;
  subtotal: number;
  isrMode: FreeReceiptIsrMode;
  calculatedIsr: number;
  /** Cómo salió `calculatedIsr` (un servidor anterior no lo manda). */
  isrCalculation?: FreeReceiptIsrCalculation | null;
  isr: number;
  /** isr − calculatedIsr */
  isrDifference: number;
  total: number;
  paidAt: string;
  reference: string | null;
  notes: string;
  payrollReady: boolean;
  payrollMissing: string[];
  covers: FreeReceiptPreviewCover[];
  coveredSubtotal: number | null;
  coveredAmount: number | null;
  errors: FreeReceiptIssue[];
  warnings: FreeReceiptIssue[];
}

export interface FreeReceiptStampResult {
  receiptId: string;
  invoiceId: string | null;
  status: string;
  uuid: string | null;
  folio: string | null;
  error: string | null;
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
  /** Etapa 2: movimientos manuales de Tesorería, vivos y revertidos, del más reciente al más antiguo. */
  manualEntries: StatementManualEntry[];
  /** Etapa 3: recibos libres («timbrado libre»), vivos y revertidos. */
  freeReceipts: StatementFreeReceipt[];
  /** Qué se puede hacer en esta sesión. Un API anterior a las etapas 2 y 3 no lo manda. */
  capabilities?: StatementCapabilities;
}

export interface DistributorStatementQuery {
  bonusFrom?: string;
  bonusTo?: string;
}
