// types/retail.ts — Venta al público por la liga del distribuidor (API `retail/`).

/** `GET /retail/config`: qué tiene encendido el ambiente. */
export interface RetailConfig {
  /** El público puede comprar los productos del catálogo de salud y la compra anota a quien lo atendió. */
  enabled: boolean;
  /** Se puede pagar sin cuenta (POST /checkout/guest). */
  guestCheckout: boolean;
}

/** pending = el cliente aún no paga; confirmed = pagado; cancelled = cancelado. */
export type RetailSaleStatus = 'pending' | 'confirmed' | 'cancelled';

export interface RetailSaleItem {
  name: string;
  quantity: number;
}

export interface RetailSaleRow {
  orderNumber: string;
  /** Fecha del pedido (ISO). */
  date: string;
  status: RetailSaleStatus;
  /** Quién compró: nombre de pila e inicial; nunca sus datos de contacto. */
  buyer: string;
  items: RetailSaleItem[];
  points: number;
  currencyCode: string;
  /** Su parte de la diferencia de precios. Solo viaja si `showProfit`. */
  profit?: number;
}

export interface RetailPeriodSummary {
  /** Nombre del periodo en curso, tal como lo da el API. */
  periodName: string | null;
  confirmedSales: number;
  points: number;
  pendingSales: number;
  profit?: number;
  currencyCode?: string;
}

/** `GET /retail/my-sales`: ventas por liga del distribuidor en sesión. */
export interface RetailMySales {
  enabled: boolean;
  showProfit: boolean;
  period: RetailPeriodSummary;
  sales: RetailSaleRow[];
  hasMore: boolean;
}
