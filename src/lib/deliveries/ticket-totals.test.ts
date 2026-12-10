// Desglose del total en el ticket de Entregas. EE. UU., 10-dic-2026: «no se ven
// los tax en el recibo» (pedido web con partidas por 200.00 y TOTAL 216.50).

import { describe, expect, it } from 'vitest';
import type { Delivery } from '@/types/deliveries';
import { buildTicketHtml } from '@/lib/delivery-print';
import { deliveryTicketTotals, type TicketTotalsSource } from './ticket-totals';

const order = (over: Partial<TicketTotalsSource> = {}): TicketTotalsSource => ({
  kind: 'order',
  currencyCode: 'USD',
  saleTotal: 216.5,
  saleSubtotal: 200,
  saleDiscountAmount: 0,
  saleTaxAmount: 16.5,
  saleShippingAmount: 0,
  ...over,
});

const sale = (over: Partial<TicketTotalsSource> = {}): TicketTotalsSource => ({
  kind: 'pos_sale',
  currencyCode: 'USD',
  saleTotal: 265.84,
  saleSubtotal: 246.5,
  saleDiscountAmount: 0,
  saleTaxAmount: 19.34,
  saleShippingAmount: 0,
  ...over,
});

const rows = (r: { label: string; amount: number }[]) => r.map((x) => [x.label, x.amount]);

describe('deliveryTicketTotals: pedido web', () => {
  it('EE. UU. con impuesto: SUBTOTAL y TAX antes del TOTAL', () => {
    const t = deliveryTicketTotals(order());
    expect(rows(t.before)).toEqual([
      ['SUBTOTAL', 200],
      ['TAX', 16.5],
    ]);
    expect(t.after).toEqual([]);
  });

  it('con impuesto y envío: las filas suman el total', () => {
    const t = deliveryTicketTotals(order({ saleTotal: 181.29, saleSubtotal: 149, saleTaxAmount: 12.29, saleShippingAmount: 20 }));
    expect(rows(t.before)).toEqual([
      ['SUBTOTAL', 149],
      ['TAX', 12.29],
      ['ENVÍO', 20],
    ]);
    expect(t.before.reduce((sum, r) => sum + r.amount, 0)).toBeCloseTo(181.29, 2);
  });

  it('México con envío: SUBTOTAL y ENVÍO, sin fila de impuesto (el precio ya lo incluye)', () => {
    const t = deliveryTicketTotals(
      order({ currencyCode: 'MXN', saleTotal: 1499, saleSubtotal: 1350, saleTaxAmount: 0, saleShippingAmount: 149 }),
    );
    expect(rows(t.before)).toEqual([
      ['SUBTOTAL', 1350],
      ['ENVÍO', 149],
    ]);
  });

  it('con descuento: va en negativo y las filas suman el total', () => {
    const t = deliveryTicketTotals(
      order({ saleTotal: 194.85, saleSubtotal: 200, saleDiscountAmount: 20, saleTaxAmount: 14.85 }),
    );
    expect(rows(t.before)).toEqual([
      ['SUBTOTAL', 200],
      ['DESCUENTO', -20],
      ['TAX', 14.85],
    ]);
  });

  it('sin impuesto, envío ni descuento no hay nada que desglosar', () => {
    const t = deliveryTicketTotals(
      order({ currencyCode: 'MXN', saleTotal: 1350, saleSubtotal: 1350, saleTaxAmount: 0 }),
    );
    expect(t).toEqual({ before: [], after: [] });
  });

  it('si los importes no cuadran con el total no se imprime ninguna fila', () => {
    const t = deliveryTicketTotals(order({ saleTotal: 230 }));
    expect(t).toEqual({ before: [], after: [] });
  });

  it('con un API anterior (sin desglose) el ticket queda como siempre', () => {
    expect(deliveryTicketTotals({ kind: 'order', currencyCode: 'USD', saleTotal: 216.5 })).toEqual({
      before: [],
      after: [],
    });
    expect(deliveryTicketTotals(order({ saleSubtotal: null, saleTaxAmount: null }))).toEqual({ before: [], after: [] });
  });

  it('impuesto añadido en otra moneda: la fila dice IMPUESTO', () => {
    const t = deliveryTicketTotals(order({ currencyCode: 'GTQ', saleTotal: 112, saleSubtotal: 100, saleTaxAmount: 12 }));
    expect(rows(t.before)).toEqual([
      ['SUBTOTAL', 100],
      ['IMPUESTO', 12],
    ]);
  });
});

describe('deliveryTicketTotals: venta de caja', () => {
  it('EE. UU.: las partidas ya traen el impuesto; se informa debajo del TOTAL', () => {
    const t = deliveryTicketTotals(sale());
    expect(t.before).toEqual([]);
    expect(rows(t.after)).toEqual([['INCLUYE TAX', 19.34]]);
  });

  it('México (IVA dentro del precio): el ticket no cambia', () => {
    const t = deliveryTicketTotals(sale({ currencyCode: 'MXN', saleTotal: 500, saleSubtotal: 431.03, saleTaxAmount: 68.97 }));
    expect(t).toEqual({ before: [], after: [] });
  });

  it('EE. UU. sin impuesto: nada que informar', () => {
    expect(deliveryTicketTotals(sale({ saleTotal: 246.5, saleTaxAmount: 0 }))).toEqual({ before: [], after: [] });
  });
});

// El ticket impreso (HTML). Datos inventados.
const delivery = (over: Partial<Delivery> = {}): Delivery =>
  ({
    id: 'd-1',
    status: 'pending',
    statusLabel: 'Pendiente de surtir',
    kind: 'order',
    deliveryMode: 'shipping',
    saleId: null,
    orderId: 'o-1',
    orderNumber: 'TL2612090099',
    saleNumber: 'TL2612090099',
    saleStatus: 'completed',
    saleCreatedAt: '2026-12-09T19:20:00.000Z',
    saleTotal: 216.5,
    saleSubtotal: 200,
    saleDiscountAmount: 0,
    saleTaxAmount: 16.5,
    saleShippingAmount: 0,
    currencyCode: 'USD',
    paymentMethod: 'credit_card',
    saleBranchId: 'b-us',
    saleBranchName: 'Almacén de ejemplo',
    customerId: 'c-1',
    customerNumber: '1000001',
    customerName: 'PERSONA DE EJEMPLO',
    recipientName: 'Persona de Ejemplo',
    recipientPhone: null,
    addressId: null,
    street: null,
    extNumber: null,
    intNumber: null,
    neighborhood: null,
    city: null,
    state: null,
    zipCode: null,
    countryId: null,
    countryName: null,
    reference: null,
    addressText: 'Calle de ejemplo 1, 00000 Ciudad, TX, Estados Unidos',
    notes: null,
    warehouseNotes: null,
    fulfillBranchId: 'b-us',
    fulfillBranchCode: '900',
    fulfillBranchName: 'Almacén de ejemplo',
    carrier: null,
    trackingNumber: null,
    requestedById: null,
    requestedByName: 'Tienda en línea',
    requestedAt: '2026-12-09T19:20:00.000Z',
    readyAt: null,
    readyByName: null,
    shippedAt: null,
    shippedByName: null,
    deliveredAt: null,
    deliveredByName: null,
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    itemsCount: 2,
    itemsUnits: 5,
    shipmentKey: 'd-1',
    shipmentSize: 1,
    items: [
      {
        id: 'i-1',
        productId: 'p-1',
        productSku: '5120',
        productName: 'CAFÉ DE EJEMPLO',
        productType: 'finished_good',
        quantity: 4,
        unitPrice: 37.5,
        total: 150,
      },
      {
        id: 'i-2',
        productId: 'p-2',
        productSku: '6920',
        productName: 'CÁPSULAS DE EJEMPLO',
        productType: 'finished_good',
        quantity: 1,
        unitPrice: 50,
        total: 50,
      },
    ],
    ...over,
  }) as Delivery;

/** Texto de las filas de una tabla del ticket: [['SUBTOTAL', 'USD 200.00'], …]. */
function tableRows(html: string, cls: string): string[][] {
  const tables = [...html.matchAll(new RegExp(`<table class="${cls}">([\\s\\S]*?)</table>`, 'g'))].map((m) => m[1]);
  return tables.flatMap((t) =>
    [...t.matchAll(/<tr><td>([\s\S]*?)<\/td><td class="num">([\s\S]*?)<\/td><\/tr>/g)].map((m) => [
      m[1],
      m[2].replace(/ /g, ' '),
    ]),
  );
}

describe('ticket de Entregas: desglose del total', () => {
  it('pedido web de EE. UU.: SUBTOTAL y TAX antes del TOTAL', () => {
    const html = buildTicketHtml(delivery());
    expect(tableRows(html, 'sub')).toEqual([
      ['SUBTOTAL', 'USD 200.00'],
      ['TAX', 'USD 16.50'],
    ]);
    expect(tableRows(html, 'tot')).toEqual([['TOTAL', 'USD 216.50']]);
    // El desglose va antes del TOTAL.
    expect(html.indexOf('<table class="sub">')).toBeLessThan(html.indexOf('<table class="tot">'));
  });

  it('pedido con descuento y envío: el descuento sale en negativo', () => {
    const html = buildTicketHtml(
      delivery({ saleTotal: 214.85, saleDiscountAmount: 20, saleTaxAmount: 14.85, saleShippingAmount: 20 }),
    );
    expect(tableRows(html, 'sub')).toEqual([
      ['SUBTOTAL', 'USD 200.00'],
      ['DESCUENTO', '-USD 20.00'],
      ['TAX', 'USD 14.85'],
      ['ENVÍO', 'USD 20.00'],
    ]);
    expect(tableRows(html, 'tot')).toEqual([['TOTAL', 'USD 214.85']]);
  });

  it('venta de caja de EE. UU.: «INCLUYE TAX» debajo del TOTAL', () => {
    const html = buildTicketHtml(
      delivery({ kind: 'pos_sale', saleId: 's-1', orderId: null, saleTotal: 216.5, saleSubtotal: 200, saleTaxAmount: 16.5 }),
    );
    expect(tableRows(html, 'sub')).toEqual([['INCLUYE TAX', 'USD 16.50']]);
    expect(html.indexOf('<table class="tot">')).toBeLessThan(html.indexOf('<table class="sub">'));
  });

  it('sin nada que desglosar (México, o un API anterior) el ticket no cambia', () => {
    const mx = buildTicketHtml(
      delivery({ currencyCode: 'MXN', saleTotal: 200, saleSubtotal: 200, saleTaxAmount: 0 }),
    );
    expect(mx).not.toContain('<table class="sub">');
    const old = buildTicketHtml(
      delivery({ saleSubtotal: undefined, saleDiscountAmount: undefined, saleTaxAmount: undefined, saleShippingAmount: undefined }),
    );
    expect(old).not.toContain('<table class="sub">');
    expect(tableRows(old, 'tot')).toEqual([['TOTAL', 'USD 216.50']]);
  });
});
