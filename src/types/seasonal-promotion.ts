// Promociones de temporada (mig 186): Buen Fin y las que sigan. Una TEMPORADA
// (nombre, arte, fecha-hora LOCAL de inicio/fin, países) agrupa PROMOCIONES
// por tipo (3x2, % de descuento, precio especial, regalo por compra) con sus
// productos, canales y, si hace falta, su propia ventana dentro de la temporada.
// Espejo del contrato del API.
//
// Ref backend:
//   - toniclife-api/src/modules/seasonal-promotions/dto/seasonal-promotions.dto.ts
//   - toniclife-api/src/modules/seasonal-promotions/seasonal-promotions.controller.ts

export type SeasonalPromoType = 'nxm' | 'percent_off' | 'fixed_price' | 'gift_with_purchase';
export type SeasonalPromoChannel = 'pos' | 'online';
export type SeasonalPointsMode = 'keep' | 'none';
export type SeasonStatus = 'upcoming' | 'active' | 'ended' | 'inactive';
export type SeasonStatusFilter = 'all' | 'active' | 'upcoming' | 'ended' | 'inactive';
export type SeasonUsageStatus = 'pending' | 'applied' | 'reverted';

/** Productos que se combinan entre sí en un "lleva N, paga M" (sabores o presentaciones de lo mismo). */
export interface NxmGroup {
  /** Nombre que ven el cajero y el comprador ("24 Shake"). */
  name: string;
  productIds: string[];
}
export interface NxmConfig {
  buy: number;
  pay: number;
  /** true = solo piezas idénticas (más los grupos); false = se combina cualquier producto. */
  sameProductOnly: boolean;
  /** Solo con `sameProductOnly`: los productos de un mismo grupo cuentan juntos. */
  groups?: NxmGroup[];
}
/**
 * Cómo se cierra el precio final de una pieza con "% de descuento": al peso más cercano
 * (la mitad sube) o quitando los centavos.
 */
export type SeasonalPriceRounding = 'nearest' | 'down';
export interface PercentOffConfig {
  percent: number;
  /** true = los puntos de las piezas con descuento bajan en el mismo porcentaje. */
  discountPoints?: boolean;
  /** Precio final de cada pieza sin centavos. Sin la llave, con centavos. */
  priceRounding?: SeasonalPriceRounding;
}
export interface FixedPriceConfig {
  /** Precio unitario final por código de país (MX, FN, US…). */
  prices: Record<string, number>;
}
export interface GiftWithPurchaseConfig {
  minQuantity: number | null;
  minAmount: number | null;
  repeat: boolean;
}
export type SeasonalPromoConfig = NxmConfig | PercentOffConfig | FixedPriceConfig | GiftWithPurchaseConfig;

export interface SeasonCountry {
  id: string;
  code: string;
  name: string;
}

/** Sucursal donde vale una promoción en la caja (mig 212). */
export interface SeasonBranch {
  id: string;
  code: string;
  name: string;
}

export interface SeasonPromotionProduct {
  productId: string;
  sku: string;
  name: string;
  slug?: string | null;
  imageUrl?: string | null;
  role: 'eligible' | 'gift';
  quantity: number;
  sortOrder: number;
  productActive?: boolean;
}

/** Un importe de venta de una promoción o de una temporada, en una moneda (solo admin). */
export interface SeasonSalesAmount {
  /** Código de moneda del país de la venta: MXN, USD… */
  currency: string;
  /** Con impuestos. */
  amount: number;
}

export interface SeasonPromotion {
  id: string;
  seasonId: string;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  imageThumbnailUrl: string | null;
  type: SeasonalPromoType;
  typeLabel: string;
  config: SeasonalPromoConfig;
  channels: SeasonalPromoChannel[];
  /** Países efectivos (temporada ∩ promoción). */
  countries: SeasonCountry[];
  countriesRestricted: boolean;
  /**
   * Sucursales donde vale en la caja (mig 212); vacío = todas las de sus países. Solo admin:
   * la tienda y el POS no lo reciben. Ausente con un API anterior.
   */
  branches?: SeasonBranch[];
  branchesRestricted?: boolean;
  /** Ventana propia (hora local 'YYYY-MM-DDTHH:mm:ss') o null = la de la temporada. */
  startsAt: string | null;
  endsAt: string | null;
  effectiveStartsAt: string;
  effectiveEndsAt: string;
  priority: number;
  maxPerSale: number | null;
  pointsMode: SeasonalPointsMode;
  excludesKitBonus: boolean;
  isActive: boolean;
  sortOrder: number;
  products: SeasonPromotionProduct[];
  /** Ventas/pedidos cobrados que la usaron. Solo admin: la tienda y el POS reciben 0. */
  usageCount: number;
  /**
   * Solo admin: lo cobrado por sus productos en esas ventas, por moneda (la mayor primero).
   * No es el total del ticket. La tienda y el POS no lo reciben.
   */
  salesAmounts?: SeasonSalesAmount[];
  createdAt: string;
  updatedAt: string;
}

export interface PromoSeason {
  id: string;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  imageThumbnailUrl: string | null;
  /** Hora local 'YYYY-MM-DDTHH:mm:ss'. */
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  status: SeasonStatus;
  sortOrder: number;
  countries: SeasonCountry[];
  promotionsCount: number;
  /** Ventas y descuento acumulados. Solo admin: la tienda y el POS reciben 0. */
  usageCount: number;
  /** Una sola suma (sin moneda); con un API al día se usa `discountAmounts`. */
  discountTotal: number;
  /**
   * Solo admin: total cobrado de las ventas y pedidos de `usageCount` (el ticket completo, con
   * impuestos; no solo los productos en promoción), por moneda (la mayor primero). Ausente con
   * un API anterior; la tienda y el POS no lo reciben.
   */
  salesAmounts?: SeasonSalesAmount[];
  /** Solo admin: descuento que las promociones otorgaron en esas ventas, por moneda. */
  discountAmounts?: SeasonSalesAmount[];
  /** Solo en el detalle. */
  promotions?: SeasonPromotion[];
  createdAt: string;
  updatedAt: string;
}

export interface CreatePromoSeasonDto {
  /** Vacío = se genera del nombre. */
  code?: string | null;
  name: string;
  description?: string | null;
  /** 'YYYY-MM-DDTHH:mm' hora local. */
  startsAt: string;
  endsAt: string;
  countryIds: string[];
  isActive?: boolean;
  sortOrder?: number;
}

export interface UpdatePromoSeasonDto extends Partial<CreatePromoSeasonDto> {
  /** '' o null = quitar la imagen. */
  imageUrl?: string | null;
}

export interface SeasonPromotionGiftInput {
  productId: string;
  quantity?: number;
}

export interface CreateSeasonPromotionDto {
  code?: string | null;
  name: string;
  description?: string | null;
  type: SeasonalPromoType;
  config: Record<string, unknown>;
  channels?: SeasonalPromoChannel[];
  /** Subconjunto de países de la temporada (vacío = todos). */
  countryIds?: string[];
  /** Sucursales donde vale en la caja (mig 212); vacío = todas. Solo viaja si hay o había límite. */
  branchIds?: string[];
  startsAt?: string | null;
  endsAt?: string | null;
  priority?: number;
  maxPerSale?: number | null;
  pointsMode?: SeasonalPointsMode;
  excludesKitBonus?: boolean;
  isActive?: boolean;
  sortOrder?: number;
  eligibleProductIds: string[];
  gifts?: SeasonPromotionGiftInput[];
}

export interface UpdateSeasonPromotionDto extends Partial<CreateSeasonPromotionDto> {
  imageUrl?: string | null;
}

export interface PromoSeasonListQueryParams {
  status?: SeasonStatusFilter;
  countryId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PromoSeasonListResponse {
  data: PromoSeason[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SeasonUsage {
  id: string;
  promotionId: string;
  promoCode: string;
  promoName: string;
  source: 'pos' | 'online';
  documentNumber: string | null;
  branchName: string | null;
  customerNumber: string | null;
  customerName: string | null;
  countryCode: string | null;
  times: number;
  discountAmount: number;
  freeUnits: number;
  giftUnits: number;
  status: SeasonUsageStatus;
  createdAt: string;
}

export interface SeasonUsageListQueryParams {
  promotionId?: string;
  status?: SeasonUsageStatus;
  page?: number;
  limit?: number;
}

export interface SeasonUsageListResponse {
  data: SeasonUsage[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Lo que la tienda recibe (GET /storefront/seasonal-promotions?country=MX). */
export interface SeasonalBundle {
  nowLocal: string;
  countryCode: string;
  timezone: string;
  seasons: PromoSeason[];
}
