// types/distributor.ts - Tipos para Centro de Negocio del distribuidor

import { RankType } from './network';

export type DistributorStatus = 'active' | 'inactive' | 'suspended' | 'pending';

export interface DistributorProfile {
  id: string;
  code: string;
  referralCode?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  rank: RankType;
  rankLabel: string;
  status: DistributorStatus;
  sponsorId?: string;
  sponsorName?: string;
  sponsorCode?: string;
  joinDate: string;
  /**
   * Día (YYYY-MM-DD) desde el que tiene periodos que ver: su fecha de registro o,
   * si tiene puntos o una comisión antes, el inicio de ese periodo. Los selectores
   * de periodo del panel no listan los anteriores (lib/distributor/periods-since).
   * Ausente en un API anterior al 8-dic-2026: se muestran todos.
   */
  periodsFrom?: string | null;
  personalLink: string;
  qrCodeUrl?: string;
}

export interface PeriodPoints {
  periodId: string;
  periodName: string;
  startDate: string;
  endDate: string;
  daysRemaining: number;

  // Puntos personales
  personalPoints: number;
  personalPointsRequired: number;
  isPersonalQualified: boolean;

  // Puntos de negocio
  businessPointsMxn: number;
  businessPointsUsd: number;

  // Puntos de grupo (red): suma CRUDA de las líneas (cps.points_group)
  groupPoints: number;

  /** Puntos de grupo CON tope: lo que realmente cuenta para el rango
   *  (cps.points_group_roll_over cuando > 0; si no, points_group). */
  groupCounted: number;
  /** Lo que se pasó del tope y NO cuenta: max(0, groupPoints - groupCounted). */
  groupRolledOver: number;

  // LEGACY: cps.points_group_roll_over tal cual (la home ya no lo usa)
  rolloverPoints: number;

  // LEGACY: suma doble-contada (compatibilidad; la home ya no lo usa)
  totalPoints: number;
}

export interface NetworkSummary {
  /** Miembros activos (network_members.is_active) del subárbol. */
  totalDistributors: number;
  inactiveDistributors: number;
  totalNetwork: number;
  /** Miembros del subárbol con puntos personales > 0 en el periodo resuelto. */
  activeDistributors: number;
  directDistributors: number;
  /** Miembros del subárbol con puntos personales >= 3300 en el periodo. */
  qualifiedDistributors: number;
  maxDepth: number;

  // Nuevos del periodo
  newThisPeriod: number;
  activatedThisPeriod: number;

  // Por nivel
  byLevel: { level: number; count: number; active: number }[];
}

/** Bloque de compras personales del agregado /dashboard. Solo lo lee
 *  /distribuidor/ventas. Sin ventas de la red (retiradas 23-oct-2026). */
export interface SalesSummary {
  personalSales: number;
  orderCount?: number;
  /** Pedidos en línea + tickets del POS del periodo (mismas filas que personalSales). */
  topProducts: { productId: string | null; productName: string; quantity: number; amount: number; points?: number }[];
}

export interface CommissionsSummary {
  periodId: string;
  totalGross: number;
  totalNet: number;
  totalPaid: number;
  totalPending: number;

  // Por tipo
  networkCommissions: number;
  generationCommissions: number;
  rankBonuses: number;
  personalCommissions: number;

  // Comparación
  changeFromLastPeriod: number;

  /** Retención de convenios de Tesorería aplicada en el periodo (mig 115). */
  companyWithholdings?: number;

  /** true si companyWithholdings incluye retención proyectada al cierre
   *  (aún sin cobrar por Tesorería). */
  companyWithholdingsProjected?: boolean;

  /** Neto después de retenciones (totalNet - companyWithholdings). */
  netAfterWithholdings?: number;

  /** Moneda REAL de los montos (el API convierte a la moneda del distribuidor
   *  cuando hay tasa del periodo; 'MXN' si no pudo convertir). */
  currencyCode?: string;
}

export interface DistributorDashboard {
  profile: DistributorProfile;
  points: PeriodPoints;
  networkSummary: NetworkSummary;
  commissionsSummary: CommissionsSummary;
  /** Solo lo lee /distribuidor/ventas. */
  salesSummary?: SalesSummary;
}

/** Resumen de comisiones del periodo ANTERIOR al resuelto (lo cobrado en el
 *  último cierre). Montos como string decimal, en la moneda de currencyCode. */
export interface PreviousPeriodCommissions {
  periodId: string;
  periodName: string;
  totalNet: string;
  companyWithholdings: string;
  netAfterWithholdings: string;
  currencyCode: string;
}

// Tipos para respuestas de API (GET /distributor/dashboard?periodId=)
export interface DashboardResponse {
  dashboard: DistributorDashboard;
  /** null cuando no existe periodo anterior. */
  previousPeriodCommissions: PreviousPeriodCommissions | null;
}

export interface ProfileUpdateRequest {
  firstName?: string;
  lastName?: string;
  phone?: string;
  avatarUrl?: string;
}

// ===== Camino de rango (GET /distributor/rank-roadmap) =====
// Vista "videojuego" del avance hacia el siguiente rango: qué le falta al
// distribuidor en cada requisito (misión), sus líneas directas (patas) y
// cuánto aporta cada una. Solo lectura; los números ya vienen redondeados.

export interface RankRoadmapRequirement {
  /** Valor exigido por mlm_ranks. */
  required: number;
  /** Valor actual del distribuidor. */
  current: number;
  /** max(0, required - current). */
  gap: number;
  /** current >= required. */
  met: boolean;
  /** 0..100 entero (100 cuando required <= 0). */
  percent: number;
}

export interface RankRoadmapRankStep {
  id: string;
  code: string;
  name: string;
  rankNumber: number;
  /** Tope por línea que se obtiene al TENER este rango (mlm_ranks.roll_over_limit). */
  rollOverLimit: number;
  /** Tope usado para evaluar el requisito de grupo de ESTE rango = tope del rango
   *  previo en la escalera (para el rango base, el propio). */
  capApplied: number;
  levelMax: number | null;
  generationMax: number | null;
  autoBonusMxn: string | null;
  autoBonusUsd: string | null;
  /** rankNumber <= rango actual. */
  isAchieved: boolean;
  /** rankNumber === rango actual. */
  isCurrent: boolean;
  /** rankNumber === rango actual + 1. */
  isNext: boolean;
  personal: RankRoadmapRequirement;
  qualifiers: RankRoadmapRequirement;
  group: RankRoadmapRequirement;
  /** Requisitos cumplidos (0..3). */
  metCount: number;
  /** rankNumber <= rango proyectado con los números de hoy. */
  isReachableNow: boolean;
  /** Para rangos por encima del actual: primer rango intermedio no cumplido. */
  blockedByRankNumber: number | null;
  /** Cuánto pueden aportar aún las líneas existentes antes de topar. */
  groupHeadroom: number;
  /** Líneas nuevas aproximadas necesarias si el headroom no alcanza. */
  newLegsNeeded: number;
}

export interface RankRoadmapLeg {
  memberId: string;
  customerId: string;
  customerNumber: string;
  name: string;
  rankName: string | null;
  status: string;
  /** Puntos personales del frontal en el periodo (0 si no tiene fila). */
  personalPoints: number;
  /** personalPoints >= qualificationThreshold. */
  isQualified: boolean;
  /** max(0, threshold - personalPoints). */
  pointsToQualify: number;
  /** Volumen de toda la pata (frontal + descendientes). */
  legVolume: number;
  /** min(legVolume, tope del rango actual). */
  counted: number;
  /** max(0, legVolume - counted). */
  rolledOver: number;
  atCap: boolean;
  /** Cuánto le falta a la pata para topar (0 sin tope). */
  headroom: number;
  memberCount: number;
  activeCount: number;
}

export interface RankRoadmapRankRef {
  id: string;
  code: string;
  name: string;
  rankNumber: number;
}

// ===== Detalle de compras del periodo (GET /distributor/purchases?periodId=) =====
// Lo lee /distribuidor/ventas: cada ticket del POS y pedido en línea con
// sucursal, forma(s) de pago, puntos, estado y productos. `summary` cuadra con
// "Ventas Personales" del dashboard (misma selección de filas).

export type DistributorPurchaseStatus = 'paid' | 'pending' | 'cancelled';

export interface DistributorPurchasePayment {
  /** Código normalizado (cash, card, credit, transfer, mercado_pago, online, ...). */
  method: string;
  amount: number;
}

export interface DistributorPurchaseItem {
  name: string;
  code: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
  /** Puntos de la línea (por unidad x cantidad). */
  points: number;
  /** Regalo de campaña de membresía (sin cobro). */
  gift: boolean;
}

export interface DistributorPurchase {
  id: string;
  source: 'pos' | 'order';
  folio: string;
  /** ISO UTC; se muestra en la zona horaria de la sucursal (`timezone`). */
  date: string;
  timezone: string;
  /** Venta del sistema anterior (M-...): hora convencional, se muestra solo la fecha. */
  legacy: boolean;
  branchCode: string | null;
  branchName: string | null;
  status: DistributorPurchaseStatus;
  /** TRUE si suma en "Ventas Personales" del periodo. */
  countsForPeriod: boolean;
  total: number;
  currencyCode: string;
  /** Puntos realmente acreditados (movimientos de puntos, con ajustes). */
  points: number;
  /** Puntos nominales del ticket; difiere de `points` cuando hubo un ajuste. */
  ticketPoints: number;
  payments: DistributorPurchasePayment[];
  items: DistributorPurchaseItem[];
}

export interface DistributorPurchasesResponse {
  period: { id: string; name: string; startDate: string; endDate: string } | null;
  /** Solo las compras que cuentan: total = Ventas Personales, count = Pedidos Personales. */
  summary: { total: number; count: number; points: number };
  /** Más reciente primero. */
  purchases: DistributorPurchase[];
}

export interface RankRoadmapResponse {
  period: {
    id: string;
    name: string;
    isClosed: boolean;
    startDate: string;
    endDate: string;
    daysRemaining: number;
  };
  /** Umbral de calificación personal (3300). */
  qualificationThreshold: number;
  personalPoints: number;
  isQualified: boolean;
  pointsToQualify: number;
  currentRank: RankRoadmapRankRef & { rollOverLimit: number };
  /** false cuando customer_period_stats.rank_id era null y se cayó al rango base. */
  rankResolvedFromPeriod: boolean;
  /** Rango que el motor asignaría HOY con los números actuales (null si ninguno). */
  projectedRank: RankRoadmapRankRef | null;
  directCount: number;
  qualifiedFirstLevel: number;
  groupVolumeRaw: number;
  groupCounted: number;
  groupRolledOver: number;
  /** Ordenadas: (1) sin calificar con puntos por pointsToQualify ASC,
   *  (2) calificadas por puntos DESC, (3) sin puntos por legVolume DESC. */
  legs: RankRoadmapLeg[];
  /** Top 5 del grupo (1). */
  closestToQualify: RankRoadmapLeg[];
  /** Escalera completa ascendente por rankNumber. */
  ranks: RankRoadmapRankStep[];
  /** Paso con isNext; null en el rango máximo. */
  nextRank: RankRoadmapRankStep | null;
  /** Kit de inicio ('basic' | 'premium' | null): sin premium la escalera se detiene en Distribuidor. */
  kitType?: string | null;
  /** Porcentajes por nivel de profundidad (mlm_level_commissions). */
  levelCommissions?: RankRoadmapLevelRule[];
  /** Porcentajes por generación (mlm_generation_commissions; rangos Plata+). */
  generationCommissions?: RankRoadmapGenerationRule[];
}

export interface RankRoadmapLevelRule {
  level: number;
  /** 0.15 = 15 % */
  basePercentage: number;
  /** 0 = no aplica */
  upgradedPercentage: number;
  qualifiersRequired: number;
}

export interface RankRoadmapGenerationRule {
  generation: number;
  percentage: number;
}
