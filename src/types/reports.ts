// reports.ts - TypeScript types for Reports module
// Ref: TONIC_LIFE_2.0_MASTER.md - Sección 5.7 Módulo Reportes

import type { BranchKind } from '@/lib/reports/branch-kind';
import type { OnlineAs, SalesBlockKind } from '@/lib/reports/online-store';

// ================================
// QUERY TYPES
// ================================

export interface DateRangeQuery {
  startDate: string;
  endDate: string;
  branchId?: string;
}

export interface SalesReportQuery extends DateRangeQuery {
  groupBy?: 'day' | 'week' | 'month';
  productId?: string;
  categoryId?: string;
  channel?: string;
}

/** Ventas por sucursal (pantalla): además acepta países de la sucursal, "MX,FN" (sin valor = todos). */
export interface SalesByBranchQuery extends SalesReportQuery {
  countries?: string;
  /** Solo CEDIS o solo CEDEAS; sin valor = todas las sucursales. */
  branchKind?: BranchKind;
  /** `branch` = pedidos en línea dentro de cada sucursal (lo normal); `store` = la tienda en línea aparte. */
  onlineAs?: 'store' | 'branch';
}

/** Los tres Excel de Ventas por sucursal: rango + países de la sucursal, "MX,FN" (sin valor = todos). */
export interface SalesByBranchDownloadQuery extends DateRangeQuery {
  countries?: string;
  /** Solo CEDIS o solo CEDEAS; sin valor = todas las sucursales. */
  branchKind?: BranchKind;
  /** `branch` = pedidos en línea dentro de cada sucursal (lo normal); `store` = la tienda en línea aparte. */
  onlineAs?: 'store' | 'branch';
}

export interface InventoryReportQuery {
  branchId?: string;
  categoryId?: string;
  lowStockThreshold?: number;
  expiringDays?: number;
}

export interface CommissionsReportQuery {
  periodId: string;
  customerId?: string;
  status?: 'pending' | 'approved' | 'paid';
}

export interface CustomerReportQuery extends DateRangeQuery {
  type?: 'new' | 'inactive' | 'active';
  inactiveDays?: number;
}

export interface AttendanceReportQuery extends DateRangeQuery {
  employeeId?: string;
  department?: string;
}

// ================================
// SALES RESPONSE TYPES
// ================================

export interface SalesSummary {
  totalSales: number;
  orderCount: number;
  averageTicket: number;
  totalItems: number;
  totalPoints: number;
  totalBusinessValue: number;
}

export interface DailySales {
  date: string;
  total: number;
  orderCount: number;
  averageTicket: number;
}

export interface ProductSales {
  productId: string;
  code: string;
  productName: string;
  quantitySold: number;
  totalSales: number;
  pointsGenerated: number;
}

/** Cuánto de una tienda en línea surte o entrega una sucursal. */
export interface OnlineStoreDelivery {
  branchId: string;
  branchCode: string;
  branchName: string;
  branchKind: BranchKind;
  orderCount: number;
  /** En la moneda de la tienda (la de la sucursal). */
  total: number;
}

export interface BranchSales {
  /** En una tienda en línea es un id estable del reporte: no existe como sucursal. */
  branchId: string;
  /** Clave de la sucursal; en una tienda en línea, "TL" + país. Opcional: API anterior no la manda. */
  branchCode?: string;
  branchName: string;
  /** Moneda de la sucursal (ISO 4217). Opcional: API anterior no la manda. */
  currencyCode?: string;
  /** La sucursal es un CEDEA; false = CEDIS (sucursal propia). Opcional: API anterior no lo manda. */
  isCedea?: boolean;
  /** En qué bloque va: tipo de sucursal o la tienda en línea. Opcional: API anterior no lo manda. */
  branchKind?: SalesBlockKind;
  /** El renglón es la tienda en línea de un país (todos sus pedidos pagados), no una sucursal. */
  isOnlineStore?: boolean;
  /** Solo en una tienda en línea: qué sucursales surten o entregan sus pedidos, de más a menos. */
  deliveredBy?: OnlineStoreDelivery[];
  /** POS completadas + pedidos de la tienda en línea pagados de la sucursal. */
  totalSales: number;
  totalMxn: number;
  totalUsd: number;
  totalCop: number;
  totalGtq: number;
  /**
   * Parte de los totales cobrada en la caja de la sucursal (ventas del POS), en su
   * moneda. posTotal + onlineTotal = totalSales. Opcional: API anterior no la manda.
   */
  posTotal?: number;
  /** Ventas del POS incluidas en orderCount. */
  posCount?: number;
  /**
   * Parte de los totales que viene de pedidos en línea (moneda de la sucursal).
   * Se cobran en la tienda en línea, no en la caja de la sucursal.
   */
  onlineTotal?: number;
  /** Pedidos en línea incluidos en orderCount. */
  onlineCount?: number;
  orderCount: number;
  averageTicket: number;
}

export interface SalesReportResponse {
  summary: SalesSummary;
  dailyData: DailySales[];
}

export interface SalesByProductResponse {
  summary: SalesSummary;
  products: ProductSales[];
}

export interface SalesFxByCurrency {
  currencyCode: string;
  total: number;
  rateToMxn: number | null;
  totalMxn: number | null;
}

// Consolidado de todos los países en MXN con la tasa CONGELADA del periodo
// (period_exchange_rates). null si el rango no corresponde a ningún periodo.
export interface SalesFxSummary {
  periodId: string;
  periodName: string;
  totalMxn: number;
  missing: string[];
  byCurrency: SalesFxByCurrency[];
}

/** Total de un tipo de sucursal en una moneda, partido en caja y pedidos en línea. */
export interface BranchKindCurrencyTotal {
  currencyCode: string;
  total: number;
  /** Lo cobrado en la caja de las sucursales. */
  posTotal: number;
  /** Pedidos de la tienda en línea: los cobra la empresa (tarjeta u OXXO). */
  onlineTotal: number;
}

/**
 * Resumen de Ventas por sucursal por tipo: CEDIS (sucursales propias, depositan día con día) y
 * CEDEAS (lo cobrado en su caja no llega al momento).
 */
export interface BranchKindSummary {
  /** Con la tienda en línea aparte hay un tercer bloque: `online`. */
  kind: SalesBlockKind;
  label: string;
  /** Sucursales de este tipo con ventas en el rango. */
  branches: number;
  orderCount: number;
  posCount: number;
  onlineCount: number;
  byCurrency: BranchKindCurrencyTotal[];
  /** Consolidado en pesos con la tasa del periodo; null si el rango no es de ningún periodo. */
  totalMxn: number | null;
  posTotalMxn: number | null;
  onlineTotalMxn: number | null;
  /** Monedas con venta que no se pudieron convertir. */
  missing: string[];
}

export interface SalesByBranchResponse {
  /** Cómo vienen los pedidos en línea. Opcional: el API anterior no lo dice (iban en cada sucursal). */
  onlineAs?: OnlineAs;
  summary: SalesSummary;
  branches: BranchSales[];
  /**
   * Siempre los dos tipos, primero CEDIS; con la tienda en línea aparte, un tercero al final.
   * Opcional: API anterior no lo manda.
   */
  kinds?: BranchKindSummary[];
  fx: SalesFxSummary | null;
}

// ================================
// INVENTORY RESPONSE TYPES
// ================================

export interface InventoryStock {
  productId: string;
  code: string;
  productName: string;
  currentStock: number;
  minStock: number;
  maxStock: number;
  isLowStock: boolean;
  branchName?: string;
}

export interface ExpiringProduct {
  lotId: string;
  productId: string;
  code: string;
  productName: string;
  lotNumber: string;
  expirationDate: string;
  daysUntilExpiration: number;
  quantity: number;
  branchName?: string;
}

export interface InventoryReportResponse {
  totalProducts: number;
  lowStockCount: number;
  items: InventoryStock[];
}

export interface LowStockReportResponse {
  count: number;
  items: InventoryStock[];
}

export interface ExpiringProductsReportResponse {
  count: number;
  items: ExpiringProduct[];
}

// ================================
// MLM/COMMISSIONS RESPONSE TYPES
// ================================

/** Totales de UNA moneda. Retenciones fiscales = isr + ivaWithholding + resico. */
export interface CommissionCurrencySummary {
  currencyCode: string;
  rows: number;
  distributors: number;
  gross: number;
  iva: number;
  ivaWithholding: number;
  isr: number;
  resico: number;
  retentions: number;
  net: number;
}

export interface CommissionSummary {
  /** Solo filas MXN. */
  totalGrossMxn: number;
  /** Solo filas USD. */
  totalGrossUsd: number;
  /** Retenciones fiscales MXN (isr + ret. IVA + resico); nunca mezcla monedas. */
  totalRetentions: number;
  /** Retenciones fiscales USD. */
  totalRetentionsUsd: number;
  totalNetMxn: number;
  totalNetUsd: number;
  distributorsWithCommission: number;
  /** Desglose por moneda (incluye COP/GTQ). */
  byCurrency: CommissionCurrencySummary[];
}

export interface DistributorCommission {
  customerId: string;
  customerName: string;
  email: string;
  rank: string;
  /** Moneda de las filas del distribuidor (una fila por distribuidor y moneda). */
  currencyCode: string;
  grossAmountMxn: number;
  grossAmountUsd: number;
  /** Retenciones fiscales en currencyCode = isr + ivaWithholding + resico. */
  retentions: number;
  isr: number;
  ivaWithholding: number;
  resico: number;
  netAmountMxn: number;
  netAmountUsd: number;
}

export interface PointsSummary {
  totalPersonalPoints: number;
  totalGroupPoints: number;
  totalBusinessValueMxn: number;
  totalBusinessValueUsd: number;
  qualifiedDistributors: number;
}

export interface TopDistributor {
  customerId: string;
  customerName: string;
  personalPoints: number;
  groupPoints: number;
  rank: string;
}

export interface RankUp {
  customerId: string;
  customerName: string;
  previousRank: string;
  newRank: string;
  achievedAt: string;
}

export interface CommissionsReportResponse {
  summary: CommissionSummary;
  distributors: DistributorCommission[];
}

export interface PointsReportResponse {
  summary: PointsSummary;
  topDistributors: TopDistributor[];
}

export interface RankUpsReportResponse {
  totalRankUps: number;
  rankUps: RankUp[];
}

// ================================
// CUSTOMER RESPONSE TYPES
// ================================

export interface NewCustomer {
  customerId: string;
  name: string;
  email: string;
  type: string;
  sponsorName?: string;
  createdAt: string;
}

export interface InactiveCustomer {
  customerId: string;
  name: string;
  email: string;
  lastOrderDate?: string;
  inactiveDays: number;
  totalPurchases: number;
}

export interface NewCustomersReportResponse {
  count: number;
  customers: NewCustomer[];
}

export interface InactiveCustomersReportResponse {
  count: number;
  customers: InactiveCustomer[];
}

// ================================
// ATTENDANCE RESPONSE TYPES
// ================================

export interface AttendanceSummary {
  totalEmployees: number;
  totalCheckIns: number;
  lateArrivals: number;
  absences: number;
  punctualityRate: number;
}

export interface EmployeeAttendance {
  employeeId: string;
  employeeNumber: string;
  name: string;
  department: string;
  daysWorked: number;
  lateArrivals: number;
  absences: number;
  totalHours: number;
}

export interface AttendanceReportResponse {
  summary: AttendanceSummary;
  employees: EmployeeAttendance[];
}

// ================================
// DASHBOARD KPIs
// ================================

export interface RecentOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  amount: number;
  status: string;
  date: string;
}

export interface TopProduct {
  productId: string;
  name: string;
  sales: number;
  revenue: number;
}

export interface RecentActivity {
  id: string;
  type: 'user' | 'order' | 'product' | 'payment' | 'system';
  message: string;
  timestamp: string;
}

/** Periodo de negocio (26→25) al que corresponden los KPIs de pedidos/ingresos. */
export interface DashboardPeriod {
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  periodNumber: number;
}

/**
 * Un país del panel SIN importes: conteos, comparativos y los ingresos solo en porcentajes.
 * Es lo que recibe cualquier colaborador (`DashboardKPIs.countries`); los importes van aparte,
 * en `CountryRevenue`, y solo a quien tiene el permiso reports:panel_amounts.
 */
export interface CountrySummary {
  countryId: string;
  code: string;
  name: string;
  currencyCode: string | null;
  orders: number;
  revenueGrowth: number;
  ordersGrowth: number;
  /** Tasa X→MXN congelada del periodo (1 para MXN; null sin tasa). API anterior no la manda. */
  rateToMxn?: number | null;
  /** Comparativos (API 22-oct-2026): valores del periodo anterior y del mismo periodo del año pasado. */
  prevOrders?: number;
  lastYearOrders?: number | null;
  revenueGrowthYoy?: number | null;
  /** Participación del país en el consolidado (%); null sin tasa o sin ventas (API 2-dic-2026). */
  revenueSharePct?: number | null;
  /** Crecimiento de ingresos vs periodo anterior (%); null sin base (API 2-dic-2026). */
  revenueGrowthVsPrev?: number | null;
  ordersGrowthYoy?: number | null;
  /** Distribuidores con compra (puntos > 0) en el periodo, en ese país. */
  buyers?: number;
  prevBuyers?: number | null;
  lastYearBuyers?: number | null;
  buyersGrowth?: number | null;
  buyersGrowthYoy?: number | null;
  /** Acervo: distribuidores activos con kit del país (hoy). */
  activeDistributors?: number;
  /** Nuevos inscritos: distribuidores con alta en el periodo (sin pendientes de kit). API anterior no lo manda. */
  newDistributors?: number;
  prevNewDistributors?: number | null;
  lastYearNewDistributors?: number | null;
  newDistributorsGrowth?: number | null;
  newDistributorsGrowthYoy?: number | null;
}

/** El mismo país CON sus importes (en la moneda del país): solo para quien ve importes. */
export interface CountryRevenue extends CountrySummary {
  revenue: number;
  /** Ingresos convertidos a MXN con la tasa del periodo (null sin tasa). */
  revenueMxn?: number | null;
  prevRevenue?: number;
  lastYearRevenue?: number | null;
}

/** El consolidado SIN importes: cuánto creció contra el periodo anterior y el año pasado, en %. */
export interface DashboardConsolidated {
  periodName: string;
  /** Monedas con ingresos pero sin tasa capturada en el periodo. */
  missing: string[];
  growth: number | null;
  growthYoy: number | null;
}

/** Plantilla de RRHH (global: la ficha no tiene sucursal) con comparativos. */
export interface DashboardHeadcount {
  current: number;
  prev: number | null;
  lastYear: number | null;
  growth: number | null;
  growthYoy: number | null;
}

export interface DashboardComparison {
  prevPeriodName: string | null;
  lastYearPeriodName: string | null;
}

/** Consolidado del periodo en MXN con la tasa congelada (como Ventas por Sucursal). */
export interface DashboardFx {
  periodName: string;
  totalMxn: number;
  /** Monedas con ingresos pero sin tasa capturada en el periodo. */
  missing: string[];
  /** Consolidado MXN del periodo anterior / año pasado con la tasa del periodo actual (API anterior no lo manda). */
  prevTotalMxn?: number | null;
  lastYearTotalMxn?: number | null;
  growth?: number | null;
  growthYoy?: number | null;
}

// ================================
// RITMO DEL PERIODO (Panel Principal)
// Espejo de PanelPaceDto del API (GET /reports/dashboard/pace): la misma
// comparación del Inicio de la app, del periodo que se esté viendo.
// ================================

/** current = en curso; closed = ya terminó; upcoming = todavía no empieza. */
export type PacePhase = 'upcoming' | 'current' | 'closed';
export type PaceSignal = 'starting' | 'ahead' | 'close' | 'behind';

/** Importes en pesos (consolidado, con la tasa congelada del periodo). */
export interface PaceAmounts {
  currency: string;
  /** Vendido hasta este momento (incluye el día en curso). */
  currentToDate: number;
  /** Vendido al cierre del último día completo. */
  currentClosed: number;
  /** Lo que la referencia llevaba al cierre de ese mismo día. */
  referenceAtClosedDay: number;
  /** Con cuánto cerró la referencia. */
  referenceTotal: number;
}

export interface PanelPaceComparison {
  /** Periodo de referencia ("OCTUBRE 2026"). */
  name: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  /** Lo acumulado como % del total de la referencia. */
  progressPct: number;
  referenceAtSameDayPct: number;
  /** Ritmo a los mismos días completos (100 = igual); null los primeros días. */
  pacePct: number | null;
  signal: PaceSignal;
  /** Curvas en % del total de la referencia (las que usa la app). */
  current: number[];
  reference: number[];
  /** Solo para quien ve importes (`PanelPace.amountsVisible`). */
  amounts?: PaceAmounts;
  /**
   * Acumulado por día en pesos: el periodo que se ve (hasta hoy) y la referencia completa. Para
   * quien no ve importes llega con las dos listas vacías: se pinta con `current` y `reference`.
   */
  series: { current: number[]; reference: number[] };
}

export interface PanelPacePeriod {
  id: string;
  number: number;
  name: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  /** Día de hoy dentro del periodo; en uno terminado, su último día; sin empezar, 0. */
  dayNumber: number;
  /** Días completos: hasta ayer en el periodo en curso; todos en uno terminado. */
  closedDay: number;
}

export interface PanelPace {
  /** false = sin pesos: la gráfica va en porcentajes. Ausente en API anterior (= con importes). */
  amountsVisible?: boolean;
  period: PanelPacePeriod | null;
  phase: PacePhase | null;
  /** Desde qué día del periodo se da veredicto de ritmo. */
  minSignalDay: number;
  /** Contra el periodo anterior. */
  previous: PanelPaceComparison | null;
  /** Contra el mismo periodo del año pasado. */
  lastYear: PanelPaceComparison | null;
}

export interface DashboardKPIs {
  /**
   * ¿La respuesta trae importes? Lo decide el servidor por el permiso reports:panel_amounts
   * (2-dic-2026). false = el panel se ve en porcentajes: `revenueByCountry` llega vacío, `fx` y
   * `totalRevenue` en null, y se usan `countries` y `consolidated`. Ausente en API anterior
   * (= con importes).
   */
  amountsVisible?: boolean;
  totalUsers: number;
  usersGrowth: number;
  totalOrders: number;
  ordersGrowth: number;
  /** null para quien no ve importes. */
  totalRevenue: number | null;
  revenueGrowth: number;
  activeDistributors: number;
  distributorsGrowth: number;
  recentOrders: RecentOrder[];
  topProducts: TopProduct[];
  recentActivity: RecentActivity[];
  /** Periodo (26→25) de los KPIs de pedidos/ingresos. Null si no hay periodos. */
  period: DashboardPeriod | null;
  /** Para navegar entre periodos (o null si no hay). */
  prevPeriodId: string | null;
  nextPeriodId: string | null;
  /** Ingresos/pedidos del periodo por país (dados de alta), México primero. Vacío sin importes. */
  revenueByCountry: CountryRevenue[];
  /** Los mismos países sin importes, en el mismo orden (API 2-dic-2026). */
  countries?: CountrySummary[];
  /** Total consolidado en MXN (null sin periodo o sin importes; ausente en API anterior). */
  fx?: DashboardFx | null;
  /** El consolidado en porcentajes (null sin periodo; API 2-dic-2026). */
  consolidated?: DashboardConsolidated | null;
  /** Colaboradores (plantilla RRHH) con comparativos; ausente en API anterior. */
  collaborators?: DashboardHeadcount;
  /** Nuevos inscritos del periodo (todos los países) con comparativos; ausente en API anterior. */
  newDistributors?: DashboardHeadcount;
  /** Nombres de los periodos contra los que se compara; ausente en API anterior. */
  comparison?: DashboardComparison | null;
}

// ================================
// ANALYTICS PAGE TYPES
// ================================

export interface MonthlySalesTrend {
  month: string;
  year: number;
  sales: number;
  orders: number;
  customers: number;
  /** Periodo de negocio del punto (27-oct-2026): nombre y rango de la tabla de periodos. */
  periodName?: string;
  startDate?: string;
  endDate?: string;
}

export interface TopProductWithGrowth {
  productId: string;
  name: string;
  sales: number;
  revenue: number;
  growth: number;
}

export interface TopDistributor {
  customerId: string;
  /** Número de distribuidor (27-oct-2026). */
  customerNumber?: string;
  name: string;
  sales: number;
  orders: number;
  teamSize: number;
  commission: number;
}

export interface CategoryPerformance {
  categoryId: string;
  category: string;
  sales: number;
  percentage: number;
  growth: number;
}

/** La ventana se resuelve por número de periodos de negocio; las fechas son opcionales (compatibilidad). */
export interface AnalyticsQuery {
  startDate?: string;
  endDate?: string;
  months?: number;
  limit?: number;
}

export interface AnalyticsKPIs {
  currentMonthSales: number;
  previousMonthSales: number;
  salesGrowth: number;
  currentMonthOrders: number;
  previousMonthOrders: number;
  ordersGrowth: number;
  currentMonthCustomers: number;
  previousMonthCustomers: number;
  customersGrowth: number;
  averageOrderValue: number;
  /** Monedas con ventas en la ventana pero sin tasa de periodo capturada (suma parcial). */
  missingRates: string[];
  /** Etiqueta de la ventana consolidada (ej: "ENERO 2026 → JULIO 2026"). */
  periodLabel: string;
}

export interface AnalyticsResponse {
  salesTrend: MonthlySalesTrend[];
  topProducts: TopProductWithGrowth[];
  topDistributors: TopDistributor[];
  categoryPerformance: CategoryPerformance[];
  kpis: AnalyticsKPIs;
}

// ================================
// PRODUCT BY PERIOD REPORT
// ================================

export interface ProductByPeriodQuery {
  periodIds: string[];
  /** Solo CEDIS o solo CEDEAS; sin valor = todas las sucursales. */
  branchKind?: BranchKind;
}

export interface ProductPeriodQuantity {
  periodId: string;
  periodName: string;
  quantity: number;
}

export interface ProductBranchPeriodRow {
  sku: string;
  productName: string;
  branchName: string;
  currencyCode: string;
  periods: ProductPeriodQuantity[];
}

export interface ProductByPeriodResponse {
  periodColumns: { id: string; name: string }[];
  rows: ProductBranchPeriodRow[];
}

// ================================
// SALES BY USER (CALL CENTER) REPORT
// ================================

export interface SalesByUserQuery {
  startDate: string;
  endDate: string;
  sellerIds?: string[];
  /** Distribuidor: número (v2 o legacy) o parte del nombre. */
  customer?: string;
  /** Solo las ventas de CEDIS o de CEDEAS; sin valor = todas las sucursales. */
  branchKind?: BranchKind;
}

export interface SaleByUserRow {
  /** pos_sales.id: abre el detalle (GET pos/sales/:id). */
  saleId: string;
  date: string;
  saleNumber: string;
  paymentMethod: string;
  units: number;
  points: number;
  capturedVia: 'terminal' | 'usuario';
  branchName: string;
  currencyCode: string;
  customerId: string;
  customerName: string;
  sellerUsername: string;
  sellerName: string;
  total: number;
  totalUsd: number;
}

export interface SalesByUserSummary {
  totalSales: number;
  totalDocuments: number;
  averageTicket: number;
  totalUsd: number;
}

export interface SalesByUserResponse {
  summary: SalesByUserSummary;
  rows: SaleByUserRow[];
}

// ================================
// NUEVOS INSCRITOS DE LA SEMANA (CALL CENTER, mig 173)
// ================================

export interface NewDistributorsQuery {
  /** Cualquier fecha YYYY-MM-DD de la semana (altas de miércoles a martes). */
  weekOf?: string;
  /** Por la sucursal del inscrito: solo CEDIS o solo CEDEAS; sin valor = todas. */
  branchKind?: BranchKind;
}

export interface NewDistributorRow {
  customerId: string;
  customerNumber: string;
  name: string;
  email: string | null;
  /** 10 dígitos (8 en GT) o null. */
  phone: string | null;
  /** +lada+número (WhatsApp / llamada) o null. */
  phoneE164: string | null;
  countryCode: string | null;
  /** basic | premium | null (sin kit). */
  kitType: string | null;
  kitPaid: boolean;
  status: string | null;
  /** YYYY-MM-DD */
  registrationDate: string;
  branchCode: string | null;
  branchName: string | null;
  sponsorNumber: string | null;
  sponsorName: string | null;
  /** Última invitación al taller por WhatsApp: queued…read | failed | null. */
  invitationStatus: string | null;
  invitationAt: string | null;
}

export interface NewDistributorsSummary {
  total: number;
  withPhone: number;
  premium: number;
  basic: number;
  noKit: number;
  pending: number;
  invited: number;
}

export interface NewDistributorsResponse {
  /** Martes del taller que cierra la semana. */
  workshopDate: string;
  start: string;
  end: string;
  prevWeekOf: string;
  nextWeekOf: string;
  summary: NewDistributorsSummary;
  rows: NewDistributorRow[];
}

// ================================
// BONO DE INSCRIPCIÓN (REPORTE_BONO_SUSCRIPCION del sistema anterior)
// ================================

/** held = apartado (26-oct-2026): patrocinador de México/Frontera sin régimen fiscal; no se puede pagar. */
export type KitBonusPaymentStatus = 'pending' | 'held' | 'paid' | 'excluded';

/** Motivo del apartado (hoy solo falta de régimen fiscal). */
export type KitBonusHoldReason = 'REGIME_MISSING';

/** Sucursal donde se vendió el kit: CEDIS (sucursales normales) y CEDEAS se pagan aparte. */
export type KitBonusBranchType = 'cedis' | 'cedeas' | 'all';

export interface KitBonusesQuery extends DateRangeQuery {
  /** Solo bonos con este estatus de pago (el API filtra) */
  status?: KitBonusPaymentStatus;
  /** País del patrocinador (quien cobra); varios separados por coma: 'MX,FN' */
  country?: string;
  /** cedis | cedeas | all (el API filtra por branches.is_cedea de la venta del kit; sin valor = todas) */
  branchType?: KitBonusBranchType;
}

export interface KitBonusRow {
  /** Identidad del bono (pos_sale_items.id | order_items.id) */
  itemId: string;
  documentUuid: string;
  kitProductId: string;
  buyerId: string;
  sponsorId: string;
  /** El kit se vendió en una CEDEA (se paga aparte de CEDIS). */
  saleBranchIsCedea?: boolean;
  /** pending (sin registro) | held (apartado, ver holdReason) | paid (montos congelados) | excluded (no se paga) */
  paymentStatus: KitBonusPaymentStatus;
  /** REGIME_MISSING = patrocinador MX/FN sin régimen fiscal asignado; null si se puede pagar */
  holdReason: KitBonusHoldReason | null;
  paymentId: string | null;
  /** YYYY-MM-DD */
  paidAt: string | null;
  paymentReference: string | null;
  paymentNotes: string | null;
  sponsorNumber: string;
  sponsorName: string;
  buyerNumber: string;
  buyerName: string;
  /** YYYY-MM-DD o null */
  registrationDate: string | null;
  /** YYYY-MM-DD, día local de la sucursal de la venta */
  purchaseDate: string;
  /** basico | premium */
  kitType: string;
  kitCode: string;
  units: number;
  /** Moneda del patrocinador */
  currencyCode: string;
  /** País del patrocinador (quien cobra): MX, FN, US, CO… */
  sponsorCountry: string | null;
  saleCountry: string | null;
  /** Régimen fiscal del patrocinador; vacío si v2 no lo tiene */
  regime: string;
  subtotal: number;
  isr: number;
  iva: number;
  ivaWithholding: number;
  resico: number;
  total: number;
  documentId: string;
  source: 'pos' | 'online';
  ruleOrigin: 'venta' | 'patrocinador' | 'ninguna';
  converted: boolean;
  missingRate: boolean;
}

export interface KitBonusesByCurrency {
  currencyCode: string;
  rows: number;
  subtotal: number;
  total: number;
}

export interface KitBonusStatusTotals {
  rows: number;
  subtotal: number;
  total: number;
  byCurrency: KitBonusesByCurrency[];
}

export interface KitBonusesSummary {
  rows: number;
  subtotal: number;
  isr: number;
  iva: number;
  ivaWithholding: number;
  resico: number;
  total: number;
  byCurrency: KitBonusesByCurrency[];
  byStatus: Record<KitBonusPaymentStatus, KitBonusStatusTotals>;
  /** Bonos apartados: patrocinador MX/FN sin régimen fiscal (no se pagan hasta capturarlo) */
  missingRegime: number;
  missingRule: number;
  missingRate: number;
}

export interface KitBonusItemRef {
  source: 'pos' | 'online';
  itemId: string;
}

export interface MarkKitBonusPaymentsPayload {
  startDate: string;
  endDate: string;
  status: 'paid' | 'excluded';
  /** Filas elegidas; si se omite, all = todos los pendientes del rango */
  items?: KitBonusItemRef[];
  all?: boolean;
  /** YYYY-MM-DD (por defecto hoy en CDMX) */
  paidAt?: string;
  reference?: string;
  notes?: string;
}

export interface KitBonusPaymentsResult {
  status: 'paid' | 'excluded';
  marked: number;
  skipped: number;
  notFound: number;
  /** Apartados que no se marcaron (API anterior: undefined) */
  held?: number;
  paidAt: string | null;
}

export interface KitBonusRevertResult {
  id: string;
  reverted: boolean;
}

/** Comprobante fiscal de un grupo PAGADO (mig 165, 20-oct-2026). */
export type KitBonusVoucherMode = 'payroll' | 'received_cfdi' | 'none';
export type KitBonusVoucherStatus =
  | 'not_stamped'
  | 'in_progress'
  | 'error'
  | 'stamped'
  | 'cancelled'
  | 'missing'
  | 'registered';

export interface KitBonusGroupVoucher {
  /** payroll = Tonic Life emite el recibo de nómina (ASIMILADOS, MXN); received_cfdi = el distribuidor emite su CFDI y Tesorería lo registra; none = no aplica. */
  mode: KitBonusVoucherMode;
  status: KitBonusVoucherStatus;
  /** invoices.id del recibo de nómina o received_cfdis.id. */
  id: string | null;
  uuid: string | null;
  folio: string | null;
  issuedAt: string | null;
  total: number | null;
  /** Último error del PAC (nómina). */
  error: string | null;
  /** Emisor del CFDI recibido. */
  issuerName: string | null;
  /** Datos del patrocinador que faltan para timbrar (vacío = listo). */
  issues: string[];
  /** true = el comprobante no cubre todos los bonos del grupo. */
  partial: boolean;
}

export interface KitBonusPayrollResult {
  invoiceId: string;
  status: string;
  uuid: string | null;
  folio: string | null;
  error: string | null;
}

export interface ReceivedCfdiResult {
  id: string;
  uuid: string;
  issuerName: string | null;
  total: number;
  issuedAt: string | null;
  linked: number;
}

export interface UnlinkReceivedCfdiResult {
  id: string;
  released: number;
}

/** Un pago del documento con el que se compró el kit (POS: pos_payments; en línea: el método del pedido). */
export interface KitBonusPaymentLine {
  /** Código del método: los del POS (cash, card, credit, transfer, deposit…) o payment_methods.code en pedidos. */
  method: string;
  /** Monto en la moneda de la sucursal de la venta. */
  amount: number;
  cardType: string | null;
  reference: string | null;
}

/**
 * Un bono (suscrito) dentro del grupo de un patrocinador. Desde el 27-oct-2026
 * trae el detalle de la inscripción (kit y clave, pago, sucursal y colocación
 * en la red) para el desplegable de la vista por patrocinador.
 */
export interface KitBonusGroupItem {
  source: 'pos' | 'online';
  itemId: string;
  /** kit_bonus_payments.id (pagado/excluido); null si está pendiente. */
  paymentId: string | null;
  buyerId: string;
  buyerNumber: string;
  buyerName: string;
  registrationDate: string | null;
  kitType: string;
  kitCode: string;
  kitName: string;
  units: number;
  purchaseDate: string;
  documentId: string;
  /** pos_sales.id | orders.id (enlace al pedido). */
  documentUuid: string;
  /** Importe de la línea del kit y total del ticket/pedido, en la moneda de la sucursal de la venta. */
  kitAmount: number;
  documentTotal: number;
  saleCurrency: string;
  branchCode: string;
  branchName: string;
  saleCountry: string | null;
  /** El kit se vendió en una CEDEA (se paga aparte de CEDIS). */
  saleBranchIsCedea?: boolean;
  payments: KitBonusPaymentLine[];
  /** Upline inmediato en la red (puede diferir del patrocinador que cobra); null si no tiene nodo. */
  placementId: string | null;
  placementNumber: string | null;
  placementName: string | null;
  subtotal: number;
  total: number;
}

/** Bonos de un patrocinador que se pagan juntos (misma moneda, régimen y estatus). */
export interface KitBonusGroup {
  key: string;
  sponsorId: string;
  sponsorNumber: string;
  sponsorName: string;
  sponsorCountry: string | null;
  currencyCode: string;
  regime: string;
  paymentStatus: KitBonusPaymentStatus;
  /** Motivo del apartado del grupo (held); null en los demás */
  holdReason: KitBonusHoldReason | null;
  paidAt: string | null;
  paymentReference: string | null;
  bonuses: number;
  units: number;
  subtotal: number;
  isr: number;
  iva: number;
  ivaWithholding: number;
  resico: number;
  total: number;
  /** true = impuestos recalculados: más de un bono pendiente y/o ISR acumulado con lo ya pagado de la semana. */
  recomputed: boolean;
  /** Semana (lunes–domingo) de la compra de los kits del grupo; null si mezcla semanas (pagos). */
  weekStart: string | null;
  weekEnd: string | null;
  /** Lo ya PAGADO de la misma canasta (patrocinador, moneda, régimen, semana): entra al tramo del ISR acumulado. */
  priorPaidBonuses: number;
  priorPaidSubtotal: number;
  priorPaidIsr: number;
  items: KitBonusGroupItem[];
  /** Comprobante del grupo pagado; null en pendientes/excluidos (o API sin la mig 165). */
  voucher: KitBonusGroupVoucher | null;
}

/** Bono PAGADO cuyo kit se canceló después: la venta ya no es candidata y hay que revertir el pago (27-oct-2026). */
export interface KitBonusPaidCancelled {
  /** kit_bonus_payments.id (para revertir) */
  id: string;
  source: 'pos' | 'online';
  documentNumber: string;
  sponsorNumber: string;
  sponsorName: string;
  buyerNumber: string;
  buyerName: string;
  kitCode: string;
  /** YYYY-MM-DD de la compra del kit */
  saleDate: string;
  currencyCode: string;
  subtotal: number;
  total: number;
  paidAt: string | null;
  saleStatus: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

/** Carga masiva de pagos desde el Excel de Tesorería (28-oct-2026): una fila por ID upline con la suma de sus bonos. */
export type KitBonusImportRowStatus =
  | 'matched'
  | 'matched_oldest'
  | 'ambiguous'
  | 'amount_mismatch'
  | 'not_found'
  | 'already_paid'
  | 'held'
  | 'invalid';
export interface KitBonusImportGroupRef {
  key: string;
  paymentStatus: KitBonusPaymentStatus;
  weekStart: string | null;
  weekEnd: string | null;
  bonuses: number;
  subtotal: number;
  isr: number;
  total: number;
  regime: string;
  currencyCode: string;
}
export interface KitBonusImportRow {
  /** Renglón del Excel (1-based) */
  row: number;
  sponsorNumber: string;
  sponsorName: string | null;
  /** Monto bruto (subtotal) del Excel */
  amount: number;
  excelIsr: number | null;
  excelNet: number | null;
  status: KitBonusImportRowStatus;
  /** Grupos pendientes que se marcan */
  groups: KitBonusImportGroupRef[];
  /** Lo que tiene el patrocinador cuando no casa o hay duda */
  candidates: KitBonusImportGroupRef[];
  computedIsr: number | null;
  /** ISR del Excel − calculado (aviso) */
  isrDiff: number | null;
  message: string;
  /** true = se marca al aplicar */
  selected: boolean;
}
export interface KitBonusImportInvalidRow {
  row: number;
  reason: string;
}
export interface KitBonusImportSummary {
  rows: number;
  matched: number;
  matchedOldest: number;
  ambiguous: number;
  amountMismatch: number;
  notFound: number;
  alreadyPaid: number;
  held: number;
  invalid: number;
  matchedAmount: number;
  excelAmount: number;
  isrWarnings: number;
}
export interface KitBonusImportPayrollGroup {
  key: string;
  sponsorNumber: string;
  sponsorName: string;
  regime: string;
  currencyCode: string;
  bonuses: number;
  subtotal: number;
  isr: number;
  total: number;
  /** kit_bonus_payments.id del grupo pagado (para timbrar) */
  paymentIds: string[];
  voucher: KitBonusGroupVoucher | null;
}
export interface KitBonusImportResult {
  fileName: string;
  sheets: string[];
  sheet: string;
  /** YYYY-MM-DD usada / propuesta */
  paidAt: string;
  paidAtHint: string | null;
  reference: string | null;
  startDate: string;
  endDate: string;
  rows: KitBonusImportRow[];
  invalid: KitBonusImportInvalidRow[];
  summary: KitBonusImportSummary;
  applied: boolean;
  marked: number;
  /** Grupos pagados por esta carga (con comprobante) para timbrar los recibos */
  payroll: KitBonusImportPayrollGroup[];
}
export interface ImportKitBonusPaymentsPayload {
  file: File;
  startDate: string;
  endDate: string;
  branchType?: KitBonusBranchType;
  country?: string;
  /** Hoja (nombre o índice 1-based); sin valor = la primera */
  sheet?: string;
  paidAt?: string;
  reference?: string;
  /** true = marca pagados; false/omitido = vista previa */
  apply?: boolean;
  /** Renglones del Excel que no se marcan */
  excludeRows?: number[];
  tieBreak?: 'oldest' | 'none';
  /** before_paid = los windowDays días anteriores a la fecha de pago (default del admin); page = startDate..endDate */
  window?: 'page' | 'before_paid';
  windowDays?: number;
}
export interface KitBonusesResponse {
  startDate: string;
  endDate: string;
  periodName: string | null;
  rates: Record<string, number>;
  summary: KitBonusesSummary;
  /** Bonos pagados cuyo kit se canceló después (API anterior: undefined). */
  paidCancelled?: KitBonusPaidCancelled[];
  /** Una fila por bono; con varios pendientes del mismo patrocinador, impuestos prorrateados del cálculo sobre la suma. */
  rows: KitBonusRow[];
  /** Compactado por patrocinador: lo que se deposita. */
  groups: KitBonusGroup[];
}

// ================================
// CORTE DE CAJA POR SUCURSAL (REPORTE_DE_CAJA del sistema anterior)
// ================================

export interface CashCutQuery {
  startDate: string;
  endDate: string;
  branchId: string;
}

export interface CashCutRow {
  documentId: string;
  customerName: string;
  total: number;
  currencyCode: string;
  paymentLabel: string;
  paymentMethod: string;
  /** ISO 8601 UTC. En un pedido en línea es el momento de su PAGO (el día en que cuenta en el corte). */
  saleDateTime: string;
  /**
   * true = pedido de la tienda en línea asignado a la sucursal: se cobró en línea,
   * no pasó por su caja. Su forma de pago dice con qué se cobró: "Stripe (tarjeta)",
   * "Stripe (OXXO)" o "Pedido en linea" si no se sabe.
   */
  isOnline?: boolean;
  /**
   * Solo pedidos en línea: dato extra del cobro. La referencia de OXXO ("Referencia 9300…") y,
   * si se pidió otro día del que se pagó, cuándo ("Pedido del 15/11/2026").
   */
  onlinePaymentLabel?: string | null;
}

export interface CashCutSummaryRow {
  paymentLabel: string;
  total: number;
}

export interface CashCutResponse {
  startDate: string;
  endDate: string;
  branchId: string;
  branchName: string;
  currencyCode: string;
  salesCount: number;
  total: number;
  /** Parte del total cobrada en la caja. Opcional: API anterior no la manda. */
  registerTotal?: number;
  /** Parte del total que son pedidos en línea (no pasaron por la caja). */
  onlineTotal?: number;
  onlineCount?: number;
  summary: CashCutSummaryRow[];
  rows: CashCutRow[];
}

// ================================
// VENTAS POR PRODUCTO CON FOLIO (CEDEAS, 21-oct-2026)
// ================================

export interface SalesByProductDetailQuery extends DateRangeQuery {
  branchId?: string;
  productId?: string;
  /** Clave o nombre del producto (contiene). */
  search?: string;
  /** Canal: sin valor = caja y tienda en línea; `pos` = solo caja; `online` = solo tienda en línea. */
  channel?: 'pos' | 'online';
  /** Solo CEDIS o solo CEDEAS; sin valor = todas las sucursales. */
  branchKind?: BranchKind;
}

/**
 * Un renglón de venta de caja completada (día y hora locales de la sucursal) o de un pedido de la
 * tienda en línea pagado (sucursal que lo surte o donde se recoge; día y hora en que se pagó).
 */
export interface ProductSaleLine {
  saleId: string;
  saleNumber: string;
  saleDate: string;
  saleTime: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  currencyCode: string;
  customerNumber: string | null;
  customerName: string;
  productId: string;
  productSku: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  points: number;
  paymentMethod: string;
  sellerName: string;
  /** `online` = pedido de la tienda en línea; sin valor o `pos` = venta de caja. */
  channel?: 'pos' | 'online';
  /** Forma de pago en palabras; la traen los pedidos en línea ("Tarjeta en línea (Stripe)"). */
  paymentLabel?: string;
  /**
   * true = las piezas del renglón salieron GRATIS por una promoción de temporada
   * (la 3.ª de un 3x2, la 6.ª de un "compra 5 y llévate 1", un regalo por compra);
   * el renglón va en $0.
   */
  freeByPromotion?: boolean;
  /** Promoción de temporada del renglón (gratis o cobrado con ella). */
  promotionCode?: string | null;
  promotionName?: string | null;
  /** Valor de lo regalado en el renglón, a precio de venta. */
  giftedValue?: number;
}

export interface ProductSalesSummary {
  productId: string;
  productSku: string;
  productName: string;
  /** Ventas (folios) distintas. */
  salesCount: number;
  /** Piezas que salieron (cobradas + gratis). */
  units: number;
  /** De esas piezas, las que salieron gratis por promociones de temporada. */
  freeUnits?: number;
  /** De esas piezas, las de pedidos de la tienda en línea. */
  onlineUnits?: number;
  amount: number;
  points: number;
  lines: ProductSaleLine[];
}

export interface SalesByProductTotals {
  sales: number;
  lines: number;
  units: number;
  /** Piezas gratis por promociones de temporada (incluidas en `units`). */
  freeUnits?: number;
  /** Piezas de pedidos de la tienda en línea (incluidas en `units`). */
  onlineUnits?: number;
  /** Pedidos de la tienda en línea (incluidos en `sales`). */
  onlineSales?: number;
  amount: number;
  points: number;
}

/** Piezas gratis de un producto por promoción de temporada. */
export interface FreeByPromotionRow {
  promotionCode: string;
  promotionName: string;
  productId: string;
  productSku: string;
  productName: string;
  /** Ventas (folios) distintas en las que salió gratis. */
  salesCount: number;
  units: number;
  /** Valor de lo regalado, a precio de venta. */
  giftedValue: number;
}

export interface SalesByProductDetailResponse {
  startDate: string;
  endDate: string;
  branchId: string | null;
  branchLabel: string;
  /** Canales que trae el reporte. */
  channel?: 'all' | 'pos' | 'online';
  totals: SalesByProductTotals;
  /** Lo que regaló cada promoción de temporada en el rango, por producto. */
  freeByPromotion?: FreeByPromotionRow[];
  products: ProductSalesSummary[];
}

// ================================
// INGRESOS EN LÍNEA POR PAÍS (GET /reports/online-sales/by-country)
// ================================

/** Lo cobrado por una pasarela (y cuenta) dentro del país. */
export interface OnlineSalesGateway {
  gateway: string;
  /** Cuenta de la pasarela ('mx', 'us'…); null si no aplica. */
  account: string | null;
  /** Texto listo para mostrar ("Stripe México"). */
  label: string;
  orders: number;
  /** Importe en la moneda del país (texto decimal). */
  total: string;
}

/**
 * Ingresos de la tienda en línea de un país en el rango. Los importes vienen como
 * texto decimal en la moneda del país. Los pedidos de Frontera cuentan en México.
 */
export interface OnlineSalesCountry {
  countryCode: string;
  countryName: string;
  currency: string;
  paidOrders: number;
  /** Piezas vendidas. */
  units: number;
  /** Productos (antes de descuentos, envío e impuestos). */
  subtotal: string;
  discount: string;
  shipping: string;
  tax: string;
  /** Total cobrado. */
  total: string;
  points: number;
  gateways: OnlineSalesGateway[];
  /** Pedidos creados que aún no se pagan (no cuentan como ingreso). */
  pendingOrders: number;
  pendingTotal: string;
}

export interface OnlineSalesByCountryResponse {
  from: string;
  to: string;
  /** Siempre vienen los cuatro países con tienda, en ceros si no hubo pedidos. */
  countries: OnlineSalesCountry[];
}

// ================================
// INVENTARIO Y VENTAS (Operaciones México, 24-nov-2026)
// ================================
// Backend: GET /reports/inventory-flow. Todo en piezas.

/** Zona del reporte: la moneda de la sucursal (México incluye Frontera). */
export type InventoryFlowCurrency = 'MXN' | 'USD' | 'COP' | 'GTQ';
export type InventoryFlowGroup = 'general' | 'warehouse' | 'store';

export interface InventoryFlowQuery {
  /** Periodo de comisiones; sin él, el que está en curso. */
  periodId?: string;
  currency?: InventoryFlowCurrency;
  /** Cuántos productos (los más vendidos). Default 15. */
  top?: number;
  /** Solo las sucursales CEDIS o solo los CEDEAS; sin valor = todas. */
  branchKind?: BranchKind;
}

export interface InventoryFlowPeriod {
  id: string;
  number: number;
  name: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  endDate: string;
  isClosed: boolean;
}

export interface InventoryFlowBranchRef {
  code: string;
  name: string;
}

export interface InventoryFlowStock {
  /** Almacén general. */
  general: number;
  /** Otros almacenes. */
  warehouses: number;
  /** Tiendas (sucursales y CEDEAS). */
  stores: number;
  /** Traspasos enviados y aún no recibidos. */
  transit: number;
  total: number;
}

export interface InventoryFlowBranchRow {
  branchId: string;
  code: string;
  name: string;
  group: InventoryFlowGroup;
  opening: number;
  /** Producción y compras recibidas en esta sucursal. */
  entries: number;
  received: number;
  sent: number;
  sales: number;
  other: number;
  closing: number;
}

export interface InventoryFlowProductRow {
  rank: number;
  productId: string;
  code: string;
  name: string;
  opening: InventoryFlowStock;
  /** Producción y compras recibidas en almacén. */
  entries: number;
  salesGross: number;
  saleReturns: number;
  /** Piezas vendidas, netas de cancelaciones. */
  sales: number;
  /** Ajustes, mermas, devoluciones, conteos y faltantes de traspaso. */
  other: number;
  closing: InventoryFlowStock;
  branches: InventoryFlowBranchRow[];
}

export interface InventoryFlowTotals {
  products: number;
  opening: InventoryFlowStock;
  entries: number;
  sales: number;
  other: number;
  closing: InventoryFlowStock;
}

export interface InventoryFlowResponse {
  period: InventoryFlowPeriod;
  currency: InventoryFlowCurrency;
  region: string;
  /** Tipo de sucursal con que se armó; null o ausente = todas (CEDIS y CEDEAS). */
  branchKind?: BranchKind | null;
  top: number;
  /** true = el periodo sigue en curso y el cierre es la existencia de este momento. */
  inProgress: boolean;
  /** Día de negocio del cierre: YYYY-MM-DD. */
  closingDate: string;
  generatedAt: string;
  groups: Record<InventoryFlowGroup, InventoryFlowBranchRef[]>;
  excluded: InventoryFlowBranchRef[];
  /** Periodos que se pueden consultar, del más reciente al más antiguo. */
  periods: InventoryFlowPeriod[];
  totals: InventoryFlowTotals;
  rows: InventoryFlowProductRow[];
}
