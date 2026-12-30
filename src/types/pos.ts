// POS Types - Frontend types matching backend DTOs
// Ref: toniclife-api/src/modules/pos/dto/

// ================================
// ENUMS
// ================================

export enum CashRegisterStatus {
  OPEN = 'open',
  CLOSED = 'closed',
  SUSPENDED = 'suspended',
}

export enum SessionStatus {
  OPEN = 'open',
  CLOSED = 'closed',
}

export enum PosSaleStatus {
  PENDING = 'pending',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  REFUNDED = 'refunded',
  PARTIAL_REFUND = 'partial_refund',
}

export enum PosPaymentMethod {
  CASH = 'cash',
  CARD = 'card',
  TRANSFER = 'transfer',
  CREDIT = 'credit',
  MIXED = 'mixed',
  CASHBACK = 'cashback',
  PROMOTION = 'promotion',
  MERCADO_PAGO = 'mercado_pago',
  USD_CASH = 'usd_cash',
  UNDEFINED = 'undefined',
}

export enum CashMovementType {
  DEPOSIT = 'deposit',
  WITHDRAWAL = 'withdrawal',
}

// ================================
// CASH REGISTER TYPES
// ================================

export interface CashRegister {
  id: string;
  branchId: string;
  branchName: string;
  name: string;
  code: string;
  status: CashRegisterStatus;
  currentSessionId?: string;
  allowNegativeBalance: boolean;
  requireOpeningAmount: boolean;
  autoPrintTicket: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateCashRegisterInput {
  branchId: string;
  name: string;
  code: string;
  allowNegativeBalance?: boolean;
  requireOpeningAmount?: boolean;
  autoPrintTicket?: boolean;
}

export interface UpdateCashRegisterInput extends Partial<CreateCashRegisterInput> {
  isActive?: boolean;
}

export interface CashRegisterQueryParams {
  branchId?: string;
  status?: CashRegisterStatus;
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CashRegisterListResponse {
  data: CashRegister[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ================================
// SESSION TYPES
// ================================

export interface SessionSummary {
  totalSales: number;
  totalCash: number;
  totalCard: number;
  totalTransfer: number;
  totalRefunds: number;
  totalDeposits: number;
  totalWithdrawals: number;
  salesCount: number;
  refundsCount: number;
}

export interface Session {
  id: string;
  cashRegisterId: string;
  cashRegisterName: string;
  branchId: string;
  branchName: string;
  openedBy: string;
  openedByName: string;
  closedBy?: string;
  closedByName?: string;
  openingAmount: number;
  openingNotes?: string;
  expectedClosingAmount?: number;
  actualClosingAmount?: number;
  difference?: number;
  closingNotes?: string;
  summary: SessionSummary;
  openedAt: string;
  closedAt?: string;
  status: SessionStatus;
  currencyId?: string;
  currencyCode?: string;
}

export interface ActiveSession {
  session: Session;
  cashRegister: {
    id: string;
    name: string;
    code: string;
    branchName: string;
  };
}

/**
 * Input para apertura de sesion. Uso INTERNO unicamente — `ensureSession()`
 * auto-abre con $0 cuando no hay sesion activa al cobrar la primera venta.
 * NO usar para construir UI de apertura manual.
 */
export interface OpenSessionInput {
  cashRegisterId: string;
  openingAmount: number;
  openingNotes?: string;
  currencyId?: string;
}

export interface SessionQueryParams {
  cashRegisterId?: string;
  branchId?: string;
  openedBy?: string;
  status?: SessionStatus;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

export interface SessionListResponse {
  data: Session[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ================================
// SALE TYPES
// ================================

export interface SaleItem {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  lotId?: string;
  lotNumber?: string;
  quantity: number;
  unitPrice: number;
  /**
   * Descuento de línea manual MÁS la parte prorrateada del cupón/descuento
   * global, en el espacio del precio (regla 29-oct-2026): en MX
   * unitPrice × quantity − discountAmount = total; en US = subtotal. Es la
   * misma rebaja que Sale.discountAmount, no otra: no mostrar ambas ni sumarlas.
   */
  discountAmount: number;
  discountPercent?: number;
  taxRate: number;
  taxAmount: number;
  subtotal: number;
  total: number;
  notes?: string;
  points: number;
  businessValue: number;
  /** true = regalo de una campaña de membresía ($0). */
  membershipGift?: boolean;
  /** Promoción de temporada que tocó el renglón (mig 186); su nombre está en Sale.seasonalPromotions. */
  seasonPromotionId?: string;
  /** discount = cobrado con la promoción de temporada; gift = pieza gratis (3x2) o regalo, en $0. */
  promoRole?: 'discount' | 'gift';
  /** Lo que valió la promoción en el renglón: el descuento, o el valor de las piezas regaladas. */
  promoDiscountAmount?: number;
  /** true = kit vendido con promoción "sin bono" (fuera del Bono de Inscripción). */
  kitBonusExcluded?: boolean;
}

/** Promoción de temporada usada en la venta (GET /pos/sales/:id). */
export interface SaleSeasonalPromotion {
  promotionId: string;
  code: string;
  name: string;
  /** nxm | percent_off | fixed_price | gift_with_purchase */
  type: string;
  /** "20% de descuento", "3x2", "Precio especial", "Regalo por compra". */
  typeLabel: string;
  seasonName: string;
  times: number;
  discountAmount: number;
  freeUnits: number;
  giftUnits: number;
  status: 'pending' | 'applied' | 'reverted';
}

/** Promoción por puntos canjeada en la venta (GET /pos/sales/:id). */
export interface SaleRedeemedPromotion {
  productId: string;
  code: string;
  name: string;
  minPointsRequired: number;
  pointsAtGrant: number;
  /** true = el derecho se alcanzó con esta misma venta. */
  grantedBySale: boolean;
  items: { code: string; name: string; quantity: number }[];
}

export interface SalePayment {
  id: string;
  paymentMethod: PosPaymentMethod;
  amount: number;
  amountReceived?: number;
  changeGiven?: number;
  cardType?: string;
  cardLast4?: string;
  authorizationCode?: string;
  referenceNumber?: string;
  status: string;
  processedAt: string;
}

export interface Sale {
  id: string;
  saleNumber: string;
  sessionId: string;
  cashRegisterId: string;
  cashRegisterName: string;
  branchId: string;
  branchName: string;
  customerId?: string;
  customerName?: string;
  customerNumber?: string;
  customerRfc?: string;
  sellerId: string;
  sellerName: string;
  /** Canal de captura: 'terminal' = caja de la sucursal; 'usuario' = cuenta
   *  personal (modo staff/call center o admin web). */
  capturedVia?: 'terminal' | 'usuario';
  /** Licencia (terminal POS) que cobró la venta; vacío en modo staff / call
   *  center y en migradas. Etiqueta y clave vienen del JOIN a pos_licenses. */
  posLicenseId?: string;
  posLicenseLabel?: string;
  posLicenseKey?: string;
  status: PosSaleStatus;
  /** Σ base de los renglones sin impuesto, YA neta del descuento global prorrateado (29-oct-2026); subtotal + taxAmount = total. */
  subtotal: number;
  /**
   * Descuento global (cupón o manual) CON impuesto: lo que ve el cliente en el
   * ticket. Ya está repartido en items[].discountAmount (regla 29-oct-2026):
   * no mostrarlos como dos descuentos ni sumarlos.
   */
  discountAmount: number;
  discountPercent?: number;
  /** 'Cupón <código>' en ventas con cupón (lo guarda el API); motivo libre en descuentos manuales. */
  discountReason?: string;
  /** Código del cupón aplicado, si hubo. */
  couponCode?: string;
  /** Impuesto YA neto del descuento global prorrateado. */
  taxAmount: number;
  total: number;
  paymentMethod: PosPaymentMethod;
  currencyId?: string;
  currencyCode?: string;
  requiresInvoice: boolean;
  invoiceId?: string;
  invoiceUuid?: string;
  notes?: string;
  cancelledAt?: string;
  cancelledByName?: string;
  cancellationReason?: string;
  itemsCount?: number;
  items: SaleItem[];
  payments: SalePayment[];
  createdAt: string;
  accumulatedPoints?: number;
  /** Saldo de puntos del periodo del cliente ANTES de esta venta. */
  pointsBalanceBefore?: number;
  /** Saldo de puntos del periodo del cliente DESPUÉS de esta venta. */
  pointsBalanceAfter?: number;
  /** Solo si la venta trae kit de inscripción (27-oct-2026): a quién inscribió; customer null = vendido a Público general. */
  enrollment?: SaleEnrollment;
  /** Promociones de temporada usadas en la venta (solo en el detalle). */
  seasonalPromotions?: SaleSeasonalPromotion[];
  /** Promociones por puntos canjeadas en la venta (solo en el detalle). */
  promotions?: SaleRedeemedPromotion[];
}

export interface SaleEnrollmentKit {
  code: string;
  name: string;
  /** basic | premium */
  kitPosition: string | null;
  quantity: number;
}

export interface SaleEnrollmentCustomer {
  id: string;
  customerNumber: string;
  fullName: string;
  /** active | pending | inactive | suspended */
  status: string;
  kitType: string | null;
  /** YYYY-MM-DD */
  registrationDate: string | null;
  sponsorId: string | null;
  sponsorNumber: string | null;
  sponsorName: string | null;
  branchCode: string | null;
  branchName: string | null;
  countryCode: string | null;
}

export interface SaleEnrollment {
  kits: SaleEnrollmentKit[];
  /** El inscrito (cliente de la venta); null = kit vendido sin inscrito ligado. */
  customer: SaleEnrollmentCustomer | null;
}

export interface CreateSaleItemInput {
  productId: string;
  quantity: number;
  lotId?: string;
  discountPercent?: number;
  discountAmount?: number;
  notes?: string;
}

export interface CreateSaleInput {
  sessionId: string;
  customerId?: string;
  customerName?: string;
  customerRfc?: string;
  items: CreateSaleItemInput[];
  discountPercent?: number;
  discountAmount?: number;
  discountReason?: string;
  requiresInvoice?: boolean;
  notes?: string;
  currencyId?: string;
  /**
   * Clave de idempotencia (UUID) por intento de cobro: si el cobro falla por
   * timeout/red y el cajero reintenta, el API devuelve la venta ya creada en
   * vez de duplicarla.
   */
  clientRequestId?: string;
}

export interface CancelSaleInput {
  cancellationReason: string;
  cfdiMotive?: '01' | '02' | '03' | '04';
}

export interface SaleQueryParams {
  sessionId?: string;
  cashRegisterId?: string;
  branchId?: string;
  /** Reportes › Ventas: solo las ventas de CEDIS o de CEDEAS; sin valor = todas las sucursales. */
  branchKind?: 'cedis' | 'cedea';
  customerId?: string;
  customerNumber?: string;
  sellerId?: string;
  /** Terminal (licencia POS) que cobró — separa ventas por caja. */
  posLicenseId?: string;
  /** terminal = con licencia POS; usuario = modo staff / call center / admin web. */
  capturedVia?: 'terminal' | 'usuario';
  status?: PosSaleStatus;
  paymentMethod?: PosPaymentMethod;
  search?: string;
  fromDate?: string;
  toDate?: string;
  withInvoice?: boolean;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface SaleListResponse {
  data: Sale[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Fila de GET /pos/sales/stats (agregados server-side — dictamen 3.3.1). */
export interface SalesStatsRow {
  currencyCode: string;
  status: string;
  count: number;
  subtotal: number;
  taxAmount: number;
  total: number;
}

/** Ventas por terminal (licencia POS) con los mismos filtros del listado.
 *  posLicenseId null = sin licencia (modo staff / call center / admin web / migradas). */
export interface SalesStatsTerminalRow {
  posLicenseId: string | null;
  label: string | null;
  licenseKey: string | null;
  branchCode: string;
  branchName: string;
  currencyCode: string;
  /** Ventas completadas. */
  count: number;
  /** Monto de las completadas. */
  total: number;
  cancelledCount: number;
}

export interface SalesStatsResponse {
  byCurrencyStatus: SalesStatsRow[];
  byTerminal?: SalesStatsTerminalRow[];
}

export interface DailySalesSummary {
  date: string;
  totalSales: number;
  totalAmount: number;
  totalCash: number;
  totalCard: number;
  totalCredit: number;
  totalTransfer: number;
  totalCashback: number;
  totalPromotion: number;
  totalMercadoPago: number;
  totalUsdCash: number;
  totalMixed: number;
  /** Cobros "Por definir" (método undefined); ausente en APIs anteriores al 3-nov-2026. */
  totalUndefined?: number;
  totalRefunds: number;
  refundsCount: number;
  averageTicket: number;
  itemsSold: number;
  /** Desglose del día por terminal (licencia POS). */
  byTerminal?: Array<{
    posLicenseId: string | null;
    label: string | null;
    licenseKey: string | null;
    salesCount: number;
    totalAmount: number;
    cancelledCount: number;
  }>;
}

// ================================
// PAYMENT TYPES
// ================================

export interface CreatePaymentInput {
  paymentMethod: PosPaymentMethod;
  amount: number;
  amountReceived?: number;
  cardType?: string;
  cardLast4?: string;
  authorizationCode?: string;
  terminalId?: string;
  referenceNumber?: string;
  bankName?: string;
  notes?: string;
  currencyId?: string;
}

export interface ProcessPaymentInput {
  saleId: string;
  payments: CreatePaymentInput[];
}

export interface PaymentResult {
  success: boolean;
  saleId: string;
  saleNumber: string;
  totalPaid: number;
  changeGiven: number;
  payments: Array<{
    id: string;
    method: string;
    amount: number;
    status: string;
  }>;
  message?: string;
  accumulatedPoints?: number;
}

// ================================
// CASH MOVEMENT TYPES
// ================================

export interface CashMovement {
  id: string;
  sessionId: string;
  movementType: CashMovementType;
  saleId?: string;
  saleNumber?: string;
  amount: number;
  direction: 'in' | 'out';
  balanceAfter?: number;
  description?: string;
  reference?: string;
  createdBy: string;
  createdByName: string;
  requiresApproval: boolean;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface CreateCashMovementInput {
  sessionId: string;
  movementType: CashMovementType;
  amount: number;
  description: string;
  reference?: string;
}

export interface CashMovementQueryParams {
  sessionId?: string;
  movementType?: CashMovementType;
  direction?: 'in' | 'out';
  pendingApproval?: boolean;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

export interface CashMovementListResponse {
  data: CashMovement[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CashBalance {
  sessionId: string;
  openingAmount: number;
  currentBalance: number;
  totalDeposits: number;
  totalWithdrawals: number;
  totalSalesCash: number;
  totalRefundsCash: number;
  pendingWithdrawals: number;
}

// ================================
// POS CART (LOCAL STATE)
// ================================

export interface PosCartItem {
  productId: string;
  productSku: string;
  productName: string;
  productImage?: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  taxAmount: number;
  isIncludedInPrice: boolean;
  discountPercent?: number;
  discountAmount?: number;
  subtotal: number;
  total: number;
  stock?: number;
  points: number;
  businessVolume: number;
  lotId?: string;
  notes?: string;
}

export interface PosCart {
  items: PosCartItem[];
  customerId?: string;
  customerName?: string;
  customerRfc?: string;
  priceTypeId?: string;
  isPublicPrice?: boolean;
  subtotal: number;
  discountPercent?: number;
  discountAmount?: number;
  discountReason?: string;
  taxAmount: number;
  total: number;
  totalPoints: number;
  totalBusinessVolume: number;
  requiresInvoice: boolean;
  notes?: string;
}

// ================================
// QUICK PRODUCT SEARCH
// ================================

export interface QuickProduct {
  id: string;
  sku: string;
  name: string;
  slug: string;
  imageUrl?: string;
  basePrice: number;
  categoryName?: string;
  stock?: number;
  isActive: boolean;
  taxRate?: number;
  isIncludedInPrice?: boolean;
  points?: number;
  businessVolume?: number;
  /** Tipo de producto. */
  productType?: string;
  /** Posición del kit (basic/premium/preferred). Solo aplica cuando productType='kit'. */
  kitPosition?: string;
  /**
   * Kit/paquete: cómo se surte. `assemble_on_sale` = se arma al vender (entonces
   * `stock` son los ARMABLES que el API ya calcula por sucursal); `prebuilt` =
   * prearmado (`stock` = existencia propia). Derivado de `kitDeductsInventory`
   * mientras el API no mande `kitStockMode` (contrato kits §4.1).
   */
  kitStockMode?: 'assemble_on_sale' | 'prebuilt';
  /**
   * Kit que se arma, agotado: el componente que lo deja en cero en la sucursal
   * (campo opcional nuevo del catálogo POS, contrato kits §4.1). null/undefined
   * cuando el API no lo manda o el kit sí se puede vender.
   */
  limitingComponent?: { code: string; name: string; need: number; available: number } | null;
  /**
   * TRUE solo para kits de inscripción reales. Gate autoritativo (mig 037)
   * que dispara el flujo de inscripción (KitProspectModal) en POS.
   * El campo kitPosition existe en paquetes legacy mal clasificados como 'kit'
   * por motivos historicos, por lo que NO se debe usar como gate por si solo.
   */
  isEnrollmentKit?: boolean;
}
