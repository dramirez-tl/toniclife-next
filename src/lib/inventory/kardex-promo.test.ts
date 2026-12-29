import { describe, expect, it } from 'vitest';
import type {
  KardexComponentOf,
  PromoDeliveryDeductionDto,
  PromoDeliveryDto,
} from '@/types/inventory';
import {
  PROMO_DELIVERIES_CSV_HEADERS,
  deductionText,
  deliveriesSummaryText,
  exportFileDate,
  promoCodesOf,
  promoDeliveriesCsvRows,
  promoMovementHint,
  promoMovementLabel,
  stockChangeText,
} from './kardex-promo';

// Datos inventados.
const promo = (code: string, name = `Promo ${code}`) => ({
  id: `id-${code}`,
  code,
  name,
  productType: 'promotional',
});
const kit = (code: string) => ({ id: `id-${code}`, code, name: `Kit ${code}`, productType: 'kit' });

const componentOf = (over: Partial<KardexComponentOf> = {}): KardexComponentOf => ({
  products: [promo('PROMO900')],
  withDirectSale: false,
  exact: true,
  ...over,
});

const deduction = (over: Partial<PromoDeliveryDeductionDto> = {}): PromoDeliveryDeductionDto => ({
  detailId: 'd1',
  movementId: 'm1',
  movementNumber: 'MOV-000001',
  direction: 'exit',
  productId: 'p1',
  productCode: '7001',
  productName: 'Cápsulas de prueba',
  quantity: 1,
  quantityBefore: 25,
  quantityAfter: 24,
  shared: false,
  exact: true,
  createdAt: '2026-01-01T18:00:05.000Z',
  ...over,
});

const delivery = (over: Partial<PromoDeliveryDto> = {}): PromoDeliveryDto => ({
  saleId: 's1',
  saleNumber: '900-20260101-0001',
  status: 'completed',
  deliveredAt: '2026-01-01T18:00:00.000Z',
  branchId: 'b1',
  branchCode: '900',
  branchName: 'Sucursal de prueba',
  quantity: 1,
  processedBy: { id: 'u1', name: 'Caja Uno' },
  deductionStatus: 'applied',
  deductions: [deduction()],
  ...over,
});

describe('promoCodesOf', () => {
  it('sin dato no hay promos', () => {
    expect(promoCodesOf(undefined)).toEqual([]);
    expect(promoCodesOf(null)).toEqual([]);
  });

  it('solo cuenta las promociones, sin repetir', () => {
    expect(
      promoCodesOf(componentOf({ products: [promo('PROMO900'), kit('KIT1'), promo('PROMO900')] })),
    ).toEqual(['PROMO900']);
  });

  it('un kit no es promo', () => {
    expect(promoCodesOf(componentOf({ products: [kit('KIT1')] }))).toEqual([]);
  });
});

describe('promoMovementLabel', () => {
  it('la salida por promo lleva la clave de la promo', () => {
    expect(promoMovementLabel('Venta POS', 'sale', componentOf())).toBe('Promoción PROMO900');
  });

  it('una venta normal conserva su etiqueta de siempre', () => {
    expect(promoMovementLabel('Venta POS', 'sale', undefined)).toBeNull();
    expect(promoMovementLabel('Venta POS', 'sale', componentOf({ products: [kit('KIT1')] }))).toBeNull();
  });

  it('la devolución por venta cancelada también dice de qué promo era', () => {
    expect(promoMovementLabel('Devolución Venta', 'return_from_customer', componentOf())).toBe(
      'Devolución · Promoción PROMO900',
    );
  });

  it('si el renglón junta venta directa y promo, dice las dos cosas', () => {
    expect(promoMovementLabel('Venta POS', 'sale', componentOf({ withDirectSale: true }))).toBe(
      'Venta POS + Promoción PROMO900',
    );
  });

  it('si el renglón junta un kit y una promo, tampoco lo deja como solo promo', () => {
    expect(
      promoMovementLabel('Venta POS', 'sale', componentOf({ products: [kit('KIT1'), promo('PROMO900')] })),
    ).toBe('Venta POS + Promoción PROMO900');
  });

  it('dos promos en el mismo renglón', () => {
    expect(
      promoMovementLabel('Venta POS', 'sale', componentOf({ products: [promo('PROMO900'), promo('PROMO900-1')] })),
    ).toBe('Promoción PROMO900 + PROMO900-1');
  });
});

describe('promoMovementHint', () => {
  it('nombra la promoción', () => {
    expect(promoMovementHint(componentOf({ products: [promo('PROMO900', 'Promo de enero')] }))).toBe(
      'Pieza entregada por la promoción: Promo de enero',
    );
  });

  it('avisa cuando se dedujo por descarte', () => {
    expect(promoMovementHint(componentOf({ exact: false }))).toContain('por descarte');
  });

  it('vacío si no es promo', () => {
    expect(promoMovementHint(undefined)).toBe('');
    expect(promoMovementHint(componentOf({ products: [kit('KIT1')] }))).toBe('');
  });
});

describe('textos de la entrega', () => {
  it('cambio de existencia', () => {
    expect(stockChangeText({ quantityBefore: 25, quantityAfter: 24 })).toBe('25 → 24');
    expect(stockChangeText({ quantityBefore: 1250, quantityAfter: 1249.5 })).toBe('1,250 → 1,249.5');
  });

  it('producto descontado', () => {
    expect(deductionText(deduction())).toBe('7001 Cápsulas de prueba ×1 (25 → 24)');
  });

  it('resumen con singular y plural', () => {
    expect(deliveriesSummaryText({ total: 1, totalQuantity: 1, cancelledCount: 0 })).toBe(
      '1 entrega · 1 pieza',
    );
    expect(deliveriesSummaryText({ total: 2393, totalQuantity: 2391, cancelledCount: 2 })).toBe(
      '2,393 entregas · 2,391 piezas · 2 canceladas',
    );
    expect(deliveriesSummaryText({ total: 3, totalQuantity: 2, cancelledCount: 1 })).toBe(
      '3 entregas · 2 piezas · 1 cancelada',
    );
  });
});

describe('promoDeliveriesCsvRows', () => {
  const formatDate = (d: PromoDeliveryDto) => `fecha:${d.saleNumber}`;

  it('un renglón por pieza descontada, con la salida en negativo', () => {
    const rows = promoDeliveriesCsvRows([delivery()], formatDate);
    expect(rows).toEqual([
      [
        '900-20260101-0001',
        'fecha:900-20260101-0001',
        'Sucursal de prueba',
        1,
        'Descontado',
        'MOV-000001',
        'Salida',
        '7001',
        'Cápsulas de prueba',
        -1,
        25,
        24,
        'Caja Uno',
      ],
    ]);
    expect(rows[0]).toHaveLength(PROMO_DELIVERIES_CSV_HEADERS.length);
  });

  it('venta cancelada: salida y devolución', () => {
    const rows = promoDeliveriesCsvRows(
      [
        delivery({
          status: 'cancelled',
          deductionStatus: 'returned',
          deductions: [
            deduction(),
            deduction({
              detailId: 'd2',
              movementNumber: 'MOV-000002',
              direction: 'return',
              quantityBefore: 24,
              quantityAfter: 25,
            }),
          ],
        }),
      ],
      formatDate,
    );
    expect(rows.map((r) => [r[4], r[6], r[9]])).toEqual([
      ['Devuelto', 'Salida', -1],
      ['Devuelto', 'Devolución', 1],
    ]);
  });

  it('una entrega sin descuento no se pierde', () => {
    const rows = promoDeliveriesCsvRows(
      [delivery({ deductionStatus: 'pending_pause', deductions: [], processedBy: undefined, branchName: undefined })],
      formatDate,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveLength(PROMO_DELIVERIES_CSV_HEADERS.length);
    expect(rows[0][2]).toBe('900');
    expect(rows[0][4]).toBe('Pendiente');
    expect(rows[0].slice(5, 12)).toEqual(['', '', '', '', '', '', '']);
    expect(rows[0][12]).toBe('');
  });
});

describe('exportFileDate', () => {
  it('usa la fecha de hora Centro, no la de UTC', () => {
    // 28-dic 18:55 hora Centro = 29-dic 00:55 UTC.
    expect(exportFileDate(new Date('2026-12-29T00:55:00Z'))).toBe('2026-12-28');
    expect(exportFileDate(new Date('2026-12-29T06:00:00Z'))).toBe('2026-12-29');
  });
});
