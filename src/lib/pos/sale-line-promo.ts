// sale-line-promo.ts — Qué promoción o descuento tocó cada renglón de una venta de caja, para
// que el detalle de la venta y la reimpresión del ticket lo digan (30-dic-2026: «3 × $631.00
// = $1,514.40» no explicaba por sí solo el 20 % de fin de año).
//
// Sale de lo que ya manda GET /pos/sales/:id:
//   - items[].seasonPromotionId / promoRole / promoDiscountAmount: promoción de temporada del
//     renglón (mig 186). Un "% de descuento" o "precio especial" deja el descuento en el
//     renglón cobrado; un "lleva N, paga M" deja las piezas cobradas sin monto y las gratis
//     APARTE en $0 (rol gift) con lo que valían.
//   - seasonalPromotions[]: nombre y tipo de cada promoción de temporada usada en la venta.
//   - promotions[]: promociones por puntos canjeadas en la venta (producto en $0).
//   - items[].membershipGift: regalo de una campaña de membresía.
//   - items[].discountAmount: descuento de línea. Con cupón o descuento global trae además la
//     parte prorrateada de ese descuento (regla 29-oct-2026), que se muestra UNA vez en los
//     totales: por eso aquí solo cuenta como descuento del renglón cuando la venta no tiene
//     descuento global.
//
// Puro (sin React ni DOM) para probarlo con vitest (sale-line-promo.test.ts).

/** Lo que necesita del renglón (SaleItem del API cumple la forma). */
export interface SaleLinePromoItem {
  productId?: string;
  unitPrice: number;
  quantity: number;
  discountAmount?: number;
  discountPercent?: number;
  membershipGift?: boolean;
  seasonPromotionId?: string;
  promoRole?: 'discount' | 'gift';
  promoDiscountAmount?: number;
  kitBonusExcluded?: boolean;
}

/** Lo que necesita de la venta (Sale del API cumple la forma). */
export interface SaleLinePromoSale {
  /** Descuento global (cupón o manual) de la cabecera. */
  discountAmount?: number;
  seasonalPromotions?: readonly {
    promotionId: string;
    name?: string;
    type?: string;
    typeLabel?: string;
  }[];
  promotions?: readonly {
    productId: string;
    minPointsRequired?: number;
    grantedBySale?: boolean;
  }[];
}

export type SaleLinePromoKind =
  /** Cobrado con descuento de una promoción de temporada (% o precio especial). */
  | 'discount'
  /** Pieza cobrada que participa en una promoción de temporada sin descuento propio (las pagadas de un 3x2). */
  | 'in_promo'
  /** Pieza gratis de una promoción de temporada (la gratis del 3x2 o el regalo por compra). */
  | 'gift'
  /** Regalo de una campaña de membresía. */
  | 'membership_gift'
  /** Promoción por puntos canjeada en la venta. */
  | 'points_promo'
  /** Descuento de línea manual (sin promoción). */
  | 'line_discount';

export interface SaleLinePromo {
  kind: SaleLinePromoKind;
  /** Texto corto: "20% de descuento", "3x2", "Gratis · 3x2", "Promoción por puntos", "Descuento"… */
  label: string;
  /** Nombre de la promoción de temporada, cuando el API lo manda. */
  promoName?: string;
  /**
   * Lo descontado del renglón (discount, line_discount) o lo que valían las piezas regaladas
   * (gift). 0 cuando no hay monto que mostrar.
   */
  amount: number;
  /** % que representa `amount` sobre precio × cantidad; solo en discount y line_discount. */
  percent?: number;
  /** Detalle extra para la pantalla: "sin bono de inscripción", "alcanzada con esta venta"… */
  note?: string;
}

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** A centavos y sin −0. */
const cents = (n: number): number => Math.round(num(n) * 100) / 100 + 0;

/** % de `amount` sobre `base`, a un decimal (20, 12.5); undefined si no hay base. */
function percentOf(amount: number, base: number): number | undefined {
  if (!(base > 0) || !(amount > 0)) return undefined;
  const pct = Math.round((amount / base) * 1000) / 10;
  return pct > 0 ? Math.min(100, pct) : undefined;
}

/**
 * La promoción o el descuento del renglón, o null si se cobró a precio normal. Con varias
 * causas a la vez gana la más específica: regalo de membresía, promoción de temporada,
 * promoción por puntos y, al final, el descuento de línea manual.
 */
export function saleLinePromo(sale: SaleLinePromoSale, item: SaleLinePromoItem): SaleLinePromo | null {
  if (item.membershipGift === true) {
    return { kind: 'membership_gift', label: 'Regalo de membresía', amount: 0 };
  }

  const listAmount = cents(num(item.unitPrice) * num(item.quantity));

  if (item.seasonPromotionId) {
    const used = (sale.seasonalPromotions ?? []).find((p) => p.promotionId === item.seasonPromotionId);
    const typeLabel = used?.typeLabel?.trim() || 'Promoción de temporada';
    const promoName = used?.name?.trim() || undefined;
    const value = Math.max(0, cents(num(item.promoDiscountAmount)));
    const note = item.kitBonusExcluded === true ? 'sin bono de inscripción' : undefined;

    if (item.promoRole === 'gift') {
      const label = used?.type === 'gift_with_purchase' ? typeLabel : `Gratis · ${typeLabel}`;
      return { kind: 'gift', label, promoName, amount: value, note };
    }
    if (value > 0) {
      return { kind: 'discount', label: typeLabel, promoName, amount: value, percent: percentOf(value, listAmount), note };
    }
    return { kind: 'in_promo', label: typeLabel, promoName, amount: 0, note };
  }

  const redeemed = item.productId ? (sale.promotions ?? []).find((p) => p.productId === item.productId) : undefined;
  if (redeemed) {
    const min = num(redeemed.minPointsRequired);
    const parts = [
      min > 0 ? `${min.toLocaleString('es-MX')} puntos` : '',
      redeemed.grantedBySale === true ? 'alcanzada con esta venta' : '',
    ].filter(Boolean);
    return { kind: 'points_promo', label: 'Promoción por puntos', amount: 0, note: parts.join(' · ') || undefined };
  }

  // Descuento de línea propio. Con descuento global el renglón trae su parte prorrateada del
  // cupón y ese descuento ya sale una vez en los totales.
  const lineDiscount = Math.max(0, cents(num(item.discountAmount)));
  if (lineDiscount > 0 && !(num(sale.discountAmount) > 0)) {
    const declared = num(item.discountPercent);
    return {
      kind: 'line_discount',
      label: 'Descuento',
      amount: lineDiscount,
      percent: declared > 0 ? declared : percentOf(lineDiscount, listAmount),
    };
  }

  return null;
}

/**
 * Texto de una línea para el ticket y para listas compactas, con el mismo formato que
 * imprime la caja bajo el renglón ("20% de descuento: -$378.60").
 */
export function saleLinePromoText(promo: SaleLinePromo, money: (n: number) => string): string {
  const note = promo.note ? ` · ${promo.note}` : '';
  switch (promo.kind) {
    case 'discount':
    case 'line_discount':
      return `${promo.label}: -${money(promo.amount)}${note}`;
    case 'gift':
      return `${promo.label}${promo.amount > 0 ? ` (valor ${money(promo.amount)})` : ''}${note}`;
    default:
      return `${promo.label}${note}`;
  }
}

/** Etiqueta del % para la pantalla: "20 %", "12.5 %". */
export function formatPromoPercent(percent: number | undefined): string {
  if (!(num(percent) > 0)) return '';
  return `${num(percent).toLocaleString('es-MX', { maximumFractionDigits: 1 })} %`;
}

/**
 * Lo que el cliente dejó de pagar por promociones de temporada en la venta: descuentos de los
 * renglones cobrados más lo que valían las piezas gratis. Informativo (los importes de la
 * venta ya vienen netos): 0 si no hubo promoción de temporada.
 */
export function saleSeasonalSavings(sale: { items?: readonly SaleLinePromoItem[] }): number {
  const total = (sale.items ?? []).reduce(
    (sum, it) => (it.seasonPromotionId ? sum + Math.max(0, num(it.promoDiscountAmount)) : sum),
    0,
  );
  return cents(total);
}
