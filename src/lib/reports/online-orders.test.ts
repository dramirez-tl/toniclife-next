import { describe, expect, it } from 'vitest';
import type { Order } from '@/types/order';
import {
  countsForPoints,
  distributorNumberOf,
  onlineOrdersTitle,
  orderStateText,
  ordersOfDistributor,
  otherPartyNote,
  pointsFor,
  roleInOrder,
} from './online-orders';

const order = (over: Partial<Order>): Order =>
  ({
    id: 'o1',
    orderNumber: 'TL2611150266',
    status: 'confirmed',
    paymentStatus: 'paid',
    total: '942.00',
    totalPoints: 406,
    items: [],
    ...over,
  }) as Order;

// Ana (900102) es la titular; Juan (900101) se lo pagó.
const BOUGHT = order({
  customer: { id: 'a', customerNumber: '900102', firstName: 'ANA', lastName: 'PEREZ', email: '' },
  purchase: {
    purchaser: { customerNumber: '900101', name: 'JUAN LOPEZ' },
    beneficiary: { customerNumber: '900102', name: 'ANA PEREZ' },
  },
});
const OWN = order({
  id: 'o2',
  orderNumber: 'TL2611150267',
  customer: { id: 'j', customerNumber: '900101', firstName: 'JUAN', lastName: 'LOPEZ', email: '' },
});

describe('distributorNumberOf', () => {
  it('acepta solo un número de distribuidor, con o sin #', () => {
    expect(distributorNumberOf('1767409')).toBe('1767409');
    expect(distributorNumberOf('  #1767409 ')).toBe('1767409');
    expect(distributorNumberOf('# 88197')).toBe('88197');
  });
  it('un nombre, un folio o nada no lo son', () => {
    for (const text of ['', '  ', null, undefined, 'maria lopez', 'TL2611150266', '1767409 maria', '1,767,409']) {
      expect(distributorNumberOf(text)).toBeNull();
    }
  });
});

describe('roleInOrder y ordersOfDistributor', () => {
  it('distingue al titular de quien pagó', () => {
    expect(roleInOrder(BOUGHT, '900102')).toBe('holder');
    expect(roleInOrder(BOUGHT, '900101')).toBe('purchaser');
    expect(roleInOrder(OWN, '900101')).toBe('holder');
    expect(roleInOrder(OWN, '900102')).toBeNull();
  });
  it('descarta los pedidos que solo coinciden por el folio', () => {
    // El buscador trae también folios que terminan en esos dígitos.
    const byFolio = order({
      id: 'o3',
      orderNumber: 'TL2611900101',
      customer: { id: 'x', customerNumber: '555', firstName: 'X', lastName: 'Y', email: '' },
    });
    expect(ordersOfDistributor([BOUGHT, OWN, byFolio], '900101').map((o) => o.id)).toEqual(['o1', 'o2']);
    expect(ordersOfDistributor([BOUGHT, OWN, byFolio], '900102').map((o) => o.id)).toEqual(['o1']);
    expect(ordersOfDistributor(undefined, '900101')).toEqual([]);
  });
  it('con un servidor anterior (sin número en el titular) no inventa coincidencias', () => {
    const old = order({ customer: { id: 'a', firstName: 'ANA', lastName: 'PEREZ', email: '' } });
    expect(ordersOfDistributor([old], '900102')).toEqual([]);
  });
});

describe('otherPartyNote', () => {
  it('dice quién lo pagó o para quién fue', () => {
    expect(otherPartyNote(BOUGHT, '900102')).toBe('Lo pagó #900101 JUAN LOPEZ');
    expect(otherPartyNote(BOUGHT, '900101')).toBe('Para #900102 ANA PEREZ');
    expect(otherPartyNote(OWN, '900101')).toBe('');
  });
  it('sin datos de la otra persona, lo dice en general', () => {
    const bare = order({ ...BOUGHT, purchase: { purchaser: {}, beneficiary: { customerNumber: '900102' } } });
    expect(otherPartyNote(bare, '900102')).toBe('Lo pagó otro distribuidor');
  });
});

describe('puntos y estado', () => {
  it('los puntos cuentan con el pedido pagado y sin cancelar', () => {
    expect(countsForPoints(BOUGHT)).toBe(true);
    expect(countsForPoints(order({ paymentStatus: 'pending' }))).toBe(false);
    expect(countsForPoints(order({ status: 'cancelled' }))).toBe(false);
  });
  it('los puntos son del titular, no de quien pagó', () => {
    expect(pointsFor(BOUGHT, '900102')).toBe(406);
    expect(pointsFor(BOUGHT, '900101')).toBeNull();
    expect(pointsFor(order({ ...OWN, paymentStatus: 'pending' }), '900101')).toBeNull();
  });
  it('junta estado y pago en un texto', () => {
    expect(orderStateText(BOUGHT)).toBe('Confirmado · Pagado');
    expect(orderStateText(order({ status: 'pending', paymentStatus: 'pending' }))).toBe('Pendiente · Sin pagar');
    expect(orderStateText(order({ status: 'cancelled', paymentStatus: 'pending' }))).toBe('Cancelado');
    expect(orderStateText(order({ status: 'raro', paymentStatus: undefined }))).toBe('raro');
  });
  it('el título cuenta en singular y plural', () => {
    expect(onlineOrdersTitle(1)).toBe('1 pedido');
    expect(onlineOrdersTitle(3)).toBe('3 pedidos');
  });
});
