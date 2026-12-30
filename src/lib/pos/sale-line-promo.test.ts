import { describe, expect, it } from 'vitest';
import {
  formatPromoPercent,
  saleLinePromo,
  saleLinePromoText,
  saleSeasonalSavings,
  type SaleLinePromoItem,
  type SaleLinePromoSale,
} from './sale-line-promo';

// Datos inventados: una venta con un 20 % de temporada, un 3x2 y una promoción por puntos.
const money = (n: number) => `$${n.toFixed(2)}`;

const SALE: SaleLinePromoSale = {
  discountAmount: 0,
  seasonalPromotions: [
    { promotionId: 'pct', name: 'Cierre de año 20 %', type: 'percent_off', typeLabel: '20% de descuento' },
    { promotionId: 'nxm', name: 'Café 3x2', type: 'nxm', typeLabel: '3x2' },
    { promotionId: 'gwp', name: 'Regalo de enero', type: 'gift_with_purchase', typeLabel: 'Regalo por compra' },
  ],
  promotions: [{ productId: 'promo-pts', minPointsRequired: 1500, grantedBySale: true }],
};

const line = (extra: Partial<SaleLinePromoItem> = {}): SaleLinePromoItem => ({
  productId: 'p1',
  unitPrice: 631,
  quantity: 3,
  discountAmount: 0,
  ...extra,
});

describe('saleLinePromo', () => {
  it('renglón a precio normal: sin etiqueta', () => {
    expect(saleLinePromo(SALE, line())).toBeNull();
  });

  it('% de descuento de temporada: nombre, monto y porcentaje sobre precio × cantidad', () => {
    const promo = saleLinePromo(
      SALE,
      line({ seasonPromotionId: 'pct', promoRole: 'discount', promoDiscountAmount: 378.6, discountAmount: 378.6 }),
    );
    expect(promo).toEqual({
      kind: 'discount',
      label: '20% de descuento',
      promoName: 'Cierre de año 20 %',
      amount: 378.6,
      percent: 20,
      note: undefined,
    });
    expect(saleLinePromoText(promo!, money)).toBe('20% de descuento: -$378.60');
  });

  it('piezas cobradas de un 3x2: participan en la promoción, sin monto', () => {
    const promo = saleLinePromo(SALE, line({ quantity: 2, seasonPromotionId: 'nxm', promoRole: 'discount' }));
    expect(promo).toMatchObject({ kind: 'in_promo', label: '3x2', promoName: 'Café 3x2', amount: 0 });
    expect(promo!.percent).toBeUndefined();
    expect(saleLinePromoText(promo!, money)).toBe('3x2');
  });

  it('pieza gratis de un 3x2: renglón en $0 con lo que valía', () => {
    const promo = saleLinePromo(
      SALE,
      line({ unitPrice: 0, quantity: 1, seasonPromotionId: 'nxm', promoRole: 'gift', promoDiscountAmount: 631 }),
    );
    expect(promo).toMatchObject({ kind: 'gift', label: 'Gratis · 3x2', amount: 631 });
    expect(saleLinePromoText(promo!, money)).toBe('Gratis · 3x2 (valor $631.00)');
  });

  it('regalo por compra: usa el nombre del tipo, sin repetir "Gratis"', () => {
    const promo = saleLinePromo(
      SALE,
      line({ unitPrice: 0, quantity: 1, seasonPromotionId: 'gwp', promoRole: 'gift', promoDiscountAmount: 0 }),
    );
    expect(promo).toMatchObject({ kind: 'gift', label: 'Regalo por compra', amount: 0 });
    expect(saleLinePromoText(promo!, money)).toBe('Regalo por compra');
  });

  it('kit con promoción "sin bono": lo avisa en la nota', () => {
    const promo = saleLinePromo(
      SALE,
      line({ seasonPromotionId: 'pct', promoRole: 'discount', promoDiscountAmount: 100, kitBonusExcluded: true }),
    );
    expect(promo!.note).toBe('sin bono de inscripción');
    expect(saleLinePromoText(promo!, money)).toBe('20% de descuento: -$100.00 · sin bono de inscripción');
  });

  it('promoción de temporada que el API ya no lista: etiqueta genérica', () => {
    const promo = saleLinePromo(
      { discountAmount: 0 },
      line({ seasonPromotionId: 'borrada', promoRole: 'discount', promoDiscountAmount: 50 }),
    );
    expect(promo).toMatchObject({ kind: 'discount', label: 'Promoción de temporada', amount: 50 });
    expect(promo!.promoName).toBeUndefined();
  });

  it('promoción por puntos canjeada en la venta', () => {
    const promo = saleLinePromo(SALE, line({ productId: 'promo-pts', unitPrice: 0, quantity: 1 }));
    expect(promo).toEqual({
      kind: 'points_promo',
      label: 'Promoción por puntos',
      amount: 0,
      note: '1,500 puntos · alcanzada con esta venta',
    });
    expect(saleLinePromoText(promo!, money)).toBe('Promoción por puntos · 1,500 puntos · alcanzada con esta venta');
  });

  it('regalo de membresía', () => {
    expect(saleLinePromo(SALE, line({ membershipGift: true, unitPrice: 0 }))).toEqual({
      kind: 'membership_gift',
      label: 'Regalo de membresía',
      amount: 0,
    });
  });

  it('descuento de línea manual: monto y % declarado o calculado', () => {
    expect(saleLinePromo(SALE, line({ unitPrice: 100, quantity: 2, discountAmount: 30 }))).toEqual({
      kind: 'line_discount',
      label: 'Descuento',
      amount: 30,
      percent: 15,
    });
    expect(
      saleLinePromo(SALE, line({ unitPrice: 100, quantity: 2, discountAmount: 20, discountPercent: 10 }))!.percent,
    ).toBe(10);
  });

  it('con cupón o descuento global, la parte prorrateada del renglón NO se muestra como descuento de línea', () => {
    const withCoupon: SaleLinePromoSale = { ...SALE, discountAmount: 99.6 };
    expect(saleLinePromo(withCoupon, line({ unitPrice: 332, quantity: 1, discountAmount: 99.6 }))).toBeNull();
    // …pero la promoción de temporada del renglón sí.
    expect(
      saleLinePromo(
        withCoupon,
        line({ seasonPromotionId: 'pct', promoRole: 'discount', promoDiscountAmount: 378.6, discountAmount: 420 }),
      ),
    ).toMatchObject({ kind: 'discount', amount: 378.6 });
  });

  it('importes en texto (como llegan de algunos endpoints) y basura: no truena', () => {
    const promo = saleLinePromo(SALE, {
      unitPrice: '313' as unknown as number,
      quantity: '2' as unknown as number,
      seasonPromotionId: 'pct',
      promoRole: 'discount',
      promoDiscountAmount: '125.20' as unknown as number,
    });
    expect(promo).toMatchObject({ kind: 'discount', amount: 125.2, percent: 20 });
    expect(saleLinePromo(SALE, { unitPrice: NaN, quantity: 1, discountAmount: undefined })).toBeNull();
  });
});

describe('formatPromoPercent', () => {
  it('entero y con un decimal; vacío si no hay %', () => {
    expect(formatPromoPercent(20)).toBe('20 %');
    expect(formatPromoPercent(12.5)).toBe('12.5 %');
    expect(formatPromoPercent(undefined)).toBe('');
    expect(formatPromoPercent(0)).toBe('');
  });
});

describe('saleSeasonalSavings', () => {
  it('suma descuentos de temporada y el valor de las piezas gratis; ignora lo demás', () => {
    expect(
      saleSeasonalSavings({
        items: [
          line({ seasonPromotionId: 'pct', promoRole: 'discount', promoDiscountAmount: 378.6 }),
          line({ seasonPromotionId: 'nxm', promoRole: 'discount' }),
          line({ unitPrice: 0, seasonPromotionId: 'nxm', promoRole: 'gift', promoDiscountAmount: 281 }),
          line({ discountAmount: 50 }),
        ],
      }),
    ).toBe(659.6);
  });

  it('sin renglones o sin promociones: 0', () => {
    expect(saleSeasonalSavings({})).toBe(0);
    expect(saleSeasonalSavings({ items: [line()] })).toBe(0);
  });
});
