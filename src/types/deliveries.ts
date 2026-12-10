// deliveries.ts - Entregas a domicilio de ventas POS (API: pos/deliveries, mig 161)
// y, desde la mig 176 (28-oct-2026), también de PEDIDOS WEB pagados en línea.
// Call Center captura las del POS al cobrar; las de pedidos web las crea el API
// al confirmarse el pago; Almacén surte ambas desde el admin.

/** 'production' = "En elaboración" (mig 182): pedido web con productos BAJO PEDIDO que se elaboran antes de surtir. */
export type DeliveryStatus = 'production' | 'pending' | 'ready' | 'shipped' | 'delivered' | 'cancelled';

/** Origen de la entrega: venta del POS (sale_id) o pedido web (order_id). */
export type DeliveryKind = 'pos_sale' | 'order';

/** Envío con paquetería o recoger en sucursal (solo pedidos web; el POS siempre envía). */
export type DeliveryMode = 'shipping' | 'pickup';

/** Etiquetas de los envíos. En un pedido para RECOGER, "listo" se dice "Listo para recoger": usar `deliveryStatusLabel` (lib/deliveries/actions). */
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  production: 'En elaboración',
  pending: 'Pendiente de surtir',
  ready: 'Listo para envío',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

export const DELIVERY_KIND_LABELS: Record<DeliveryKind, string> = {
  pos_sale: 'Venta POS',
  order: 'Pedido web',
};

export const DELIVERY_MODE_LABELS: Record<DeliveryMode, string> = {
  shipping: 'Envío a domicilio',
  pickup: 'Recoger en sucursal',
};

export interface DeliveryQuery {
  branchId?: string;
  /** Lista separada por comas (pending,ready,…). */
  status?: string;
  fromDate?: string;
  toDate?: string;
  mine?: boolean;
  includeUnpaid?: boolean;
  customerId?: string;
  search?: string;
  /** Solo ventas POS o solo pedidos web; sin filtro = ambas. */
  /** pos_sale | order | all (sin valor el API devuelve solo ventas POS). */
  kind?: DeliveryKind | 'all';
  /** Forma de entrega: envío a domicilio o recoger en sucursal; sin valor = todas. */
  mode?: DeliveryMode;
  /** País de la sucursal que surte (MX incluye Frontera); sin valor = todos. */
  country?: string;
  page?: number;
  limit?: number;
}

/** Pieza que compone un kit / paquete / promoción (lo que Almacén debe meter). */
export interface DeliveryItemComponent {
  productId: string;
  sku: string | null;
  name: string;
  quantityPerUnit: number;
  quantityTotal: number;
}

export interface DeliveryItem {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productType: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
  /** Contenido resuelto para el país de la sucursal que surte (solo kits, paquetes y promos). */
  components?: DeliveryItemComponent[];
  /**
   * Texto a estampar que el comprador escribió en la tienda (mig 179; solo
   * pedidos web). null = sin personalización; ausente con un API anterior.
   * Almacén lo estampa ANTES de enviar: se pinta destacado en el detalle,
   * la hoja de surtido y el ticket.
   */
  personalization?: string | null;
  /**
   * mig 182: la línea es BAJO PEDIDO (se elabora al recibir la compra; la
   * produce Inventario › Bajo pedido antes de surtir). Ausente con un API anterior.
   */
  madeToOrder?: boolean;
}

export interface Delivery {
  id: string;
  status: DeliveryStatus;
  statusLabel: string;
  /** Venta POS o pedido web (mig 176). */
  kind: DeliveryKind;
  /** Envío a domicilio o recoger en sucursal (POS siempre 'shipping'). */
  deliveryMode: DeliveryMode;
  /** Venta del POS; null cuando la entrega es de un pedido web. */
  saleId: string | null;
  /** Pedido web; null cuando la entrega es de una venta POS. */
  orderId: string | null;
  /** Folio del pedido web (= saleNumber cuando kind === 'order'). */
  orderNumber: string | null;
  /** Folio: sale_number del POS u order_number del pedido web. */
  saleNumber: string;
  /** POS: pos_sales.status; pedido web: 'completed' si está pagado (confirmed), si no orders.status. */
  saleStatus: string;
  saleCreatedAt: string;
  saleTotal: number;
  /**
   * Desglose del total para el ticket (10-dic-2026; ausentes con un API anterior).
   * Pedido web: `saleSubtotal` es la suma de las partidas y el total es
   * subtotal − descuento + impuesto + envío. Venta de caja: `saleSubtotal` es la
   * base sin impuesto y el impuesto ya va dentro del total de cada partida.
   */
  saleSubtotal?: number | null;
  saleDiscountAmount?: number | null;
  saleTaxAmount?: number | null;
  /** Envío cobrado en el pedido web (0 en ventas de caja). */
  saleShippingAmount?: number | null;
  currencyCode: string;
  /** Pedido web: código del método de pago (credit_card, stripe…). */
  paymentMethod: string;
  saleBranchId: string;
  saleBranchName: string;
  customerId: string | null;
  customerNumber: string | null;
  customerName: string | null;
  recipientName: string;
  recipientPhone: string | null;
  addressId: string | null;
  street: string | null;
  extNumber: string | null;
  intNumber: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  countryId: string | null;
  countryName: string | null;
  reference: string | null;
  addressText: string;
  notes: string | null;
  warehouseNotes: string | null;
  fulfillBranchId: string;
  fulfillBranchCode: string;
  fulfillBranchName: string;
  carrier: string | null;
  trackingNumber: string | null;
  /** Null en pedidos web de compradores sin usuario (invitados). */
  requestedById: string | null;
  /** Call Center / usuario que capturó; 'Tienda en línea' en pedidos web. */
  requestedByName: string;
  requestedAt: string;
  readyAt: string | null;
  readyByName: string | null;
  shippedAt: string | null;
  shippedByName: string | null;
  deliveredAt: string | null;
  deliveredByName: string | null;
  /**
   * Recoger en sucursal (11-nov-2026): quién recogió el pedido en mostrador (lo captura
   * quien entrega). Ausente con un API anterior.
   */
  receivedByName?: string | null;
  /** Recoger en sucursal: terminal del POS desde la que se entregó (la llena el API). */
  handoffTerminal?: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  /** mig 182: cuándo y quién marcó elaborado un pedido bajo pedido. */
  producedAt?: string | null;
  producedByName?: string | null;
  itemsCount: number;
  itemsUnits: number;
  /** Clave del envío: varias entregas con la misma clave = un solo paquete (envío consolidado). */
  shipmentKey: string;
  /** Entregas (ventas) que comparten el envío; 1 = sencillo. */
  shipmentSize: number;
  /**
   * ENVÍO con folio de Call Center (API mig 211, 17-nov-2026): la cabecera con el destino a
   * la que se le suman ventas de uno o varios distribuidores. Ausentes o null en entregas
   * anteriores, en pedidos web y con un API anterior.
   */
  shipmentId?: string | null;
  /** ENV-2026-000123 */
  shipmentFolio?: string | null;
  /** open = en captura (Call Center le sigue sumando ventas; aún no se surte) · closed = terminado. */
  shipmentStatus?: ShipmentStatus | null;
  /** Enviar sin ticket y sin nota dentro del paquete. */
  shipmentNoTicket?: boolean;
  /** Se le sumó una venta o se corrigió el destino DESPUÉS de terminarlo: hay que volver a imprimir. */
  shipmentChangedAfterCloseAt?: string | null;
  /** Solo en el detalle. */
  items?: DeliveryItem[];
  /** Solo en el detalle de un envío consolidado: todas las ventas del paquete. */
  shipmentDeliveries?: ShipmentDeliverySummary[];
  /** Solo en el detalle de un envío consolidado: productos de todas las ventas, por producto. */
  shipmentItems?: ShipmentItem[];
}

/** Estado de la cabecera del envío (mig 211). */
export type ShipmentStatus = 'open' | 'closed' | 'cancelled';

export interface ShipmentDeliverySummary {
  id: string;
  saleId: string | null;
  saleNumber: string;
  status: DeliveryStatus;
  statusLabel: string;
  customerNumber: string | null;
  customerName: string | null;
  saleTotal: number;
  itemsCount: number;
  itemsUnits: number;
}

export interface ShipmentItem {
  productId: string;
  productSku: string;
  productName: string;
  productType: string | null;
  quantity: number;
  perSale: { saleNumber: string; customerNumber: string | null; quantity: number }[];
  components?: DeliveryItemComponent[];
}

export interface DeliveryStatusCounts {
  /** En elaboración (bajo pedido, mig 182); ausente con un API anterior. */
  production?: number;
  pending: number;
  ready: number;
  shipped: number;
  delivered: number;
  cancelled: number;
}

export interface DeliveryListResponse {
  data: Delivery[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: DeliveryStatusCounts;
  /**
   * Entregas por país de la sucursal que surte, con los mismos filtros y estado que la lista
   * pero sin el filtro de país (pestañas por país). Ausente con un API anterior.
   */
  countryCounts?: Record<string, number>;
}

export interface UpdateDeliveryStatusPayload {
  status: DeliveryStatus;
  carrier?: string;
  trackingNumber?: string;
  warehouseNotes?: string;
  reason?: string;
  /** Recoger en sucursal: quién recoge el pedido (al marcar entregado en mostrador; máx. 255). */
  receivedByName?: string;
}

export interface UpdateDeliveryPayload {
  carrier?: string;
  trackingNumber?: string;
  warehouseNotes?: string;
  recipientPhone?: string;
}

/**
 * Paquetería ACTIVA del catálogo por país (`GET /pos/deliveries/carriers`, mig 200) para
 * elegirla al marcar un envío. La entrega sigue guardando solo el nombre (`carrier`).
 */
export interface DeliveryCarrierOption {
  id: string;
  /** País de la tienda: MX (incluye Frontera), US, CO o GT. */
  countryCode: string;
  name: string;
  isDefault: boolean;
}
