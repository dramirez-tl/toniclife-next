import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ONLINE_AS,
  ONLINE_AS_OPTIONS,
  SALES_BLOCK_LABEL,
  SALES_BLOCK_ROW_LABEL,
  groupBranchesByBlock,
  onlineAsHint,
  onlineAsParam,
  parseOnlineAs,
  salesBlockCount,
  salesBlockOf,
  servedOnlineAs,
} from './online-store';

describe('interruptor de los pedidos en línea', () => {
  it('ofrece dentro de cada sucursal (lo normal) y la tienda aparte, en ese orden', () => {
    expect(DEFAULT_ONLINE_AS).toBe('branch');
    expect(ONLINE_AS_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ['branch', 'Dentro de cada sucursal'],
      ['store', 'Como tienda aparte'],
    ]);
  });

  it('lee lo guardado en la dirección: solo "store" cambia lo normal', () => {
    expect(parseOnlineAs(undefined)).toBe('branch');
    expect(parseOnlineAs(null)).toBe('branch');
    expect(parseOnlineAs('')).toBe('branch');
    expect(parseOnlineAs('branch')).toBe('branch');
    expect(parseOnlineAs('lo-que-sea')).toBe('branch');
    expect(parseOnlineAs('store')).toBe('store');
    expect(parseOnlineAs(' STORE ')).toBe('store');
  });

  it('al API siempre viaja lo elegido, para no depender de lo que responde sin el parámetro', () => {
    expect(onlineAsParam('store')).toBe('store');
    expect(onlineAsParam('branch')).toBe('branch');
    expect(onlineAsParam(undefined)).toBe('branch');
    expect(onlineAsParam(null)).toBe('branch');
  });

  it('la ayuda dice qué se está viendo', () => {
    expect(onlineAsHint('store')).toContain('Una tienda por país');
    expect(onlineAsHint('branch')).toContain('igual que en su corte de caja');
  });

  it('describe la respuesta por lo que dice el API; el API anterior repartía en cada sucursal', () => {
    expect(servedOnlineAs({ onlineAs: 'store' })).toBe('store');
    expect(servedOnlineAs({ onlineAs: 'branch' })).toBe('branch');
    expect(servedOnlineAs({})).toBe('branch');
    expect(servedOnlineAs(undefined)).toBe('branch');
    expect(servedOnlineAs(null)).toBe('branch');
  });
});

describe('bloques de Ventas por sucursal con la tienda en línea', () => {
  const rows = [
    { branchCode: '164', branchKind: 'cedis', isCedea: false, isOnlineStore: false },
    { branchCode: 'TLMX', branchKind: 'online', isCedea: false, isOnlineStore: true },
    { branchCode: '200', branchKind: 'cedea', isCedea: true, isOnlineStore: false },
    { branchCode: '118', branchKind: 'cedis', isCedea: false, isOnlineStore: false },
    { branchCode: 'TLUS', branchKind: 'online', isCedea: false, isOnlineStore: true },
  ];

  it('cada renglón sabe su bloque: la tienda en línea no es CEDIS ni CEDEA', () => {
    expect(rows.map(salesBlockOf)).toEqual(['cedis', 'online', 'cedea', 'cedis', 'online']);
    // Basta cualquiera de las dos señales; sin datos (API anterior) es CEDIS.
    expect(salesBlockOf({ isOnlineStore: true })).toBe('online');
    expect(salesBlockOf({ branchKind: 'online' })).toBe('online');
    expect(salesBlockOf({})).toBe('cedis');
    expect(salesBlockOf({ isCedea: true })).toBe('cedea');
  });

  it('agrupa en CEDIS, CEDEAS y al final la tienda, conservando el orden dentro del bloque', () => {
    const blocks = groupBranchesByBlock(rows);
    expect(blocks.map((b) => [b.kind, b.label, b.branches.map((r) => r.branchCode)])).toEqual([
      ['cedis', 'CEDIS', ['164', '118']],
      ['cedea', 'CEDEAS', ['200']],
      ['online', 'Tienda en línea', ['TLMX', 'TLUS']],
    ]);
    expect(blocks[2].description).toContain('no pasan por ninguna caja');
  });

  it('un bloque sin renglones no aparece: como antes, solo CEDIS y CEDEAS', () => {
    const before = groupBranchesByBlock(rows.filter((r) => !r.isOnlineStore));
    expect(before.map((b) => b.kind)).toEqual(['cedis', 'cedea']);
    expect(groupBranchesByBlock([])).toEqual([]);
  });

  it('cuenta sucursales o tiendas según el bloque', () => {
    expect(salesBlockCount('cedis', 1)).toBe('1 sucursal');
    expect(salesBlockCount('cedea', 12)).toBe('12 sucursales');
    expect(salesBlockCount('online', 1)).toBe('1 tienda');
    expect(salesBlockCount('online', 3)).toBe('3 tiendas');
  });

  it('nombra el bloque y el tipo de cada renglón (columna del CSV)', () => {
    expect(SALES_BLOCK_LABEL).toEqual({ cedis: 'CEDIS', cedea: 'CEDEAS', online: 'Tienda en línea' });
    expect(SALES_BLOCK_ROW_LABEL).toEqual({ cedis: 'CEDIS', cedea: 'CEDEA', online: 'Tienda en línea' });
  });
});
