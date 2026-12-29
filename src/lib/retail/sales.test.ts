// sales.test.ts — Las ventas por liga en una línea.

import { describe, expect, it } from 'vitest';
import { saleItemsLine } from './sales';

describe('saleItemsLine', () => {
  it('la cantidad solo se escribe cuando es más de una pieza', () => {
    expect(
      saleItemsLine([
        { name: 'Jimmy Coffee', quantity: 2 },
        { name: '24 Shake', quantity: 1 },
      ]),
    ).toBe('2 × Jimmy Coffee, 24 Shake');
  });

  it('no lista renglones sin nombre o sin piezas', () => {
    expect(
      saleItemsLine([
        { name: '  ', quantity: 1 },
        { name: 'Té verde', quantity: 0 },
        { name: ' Avena ', quantity: 3 },
      ]),
    ).toBe('3 × Avena');
  });

  it('sin productos queda vacío', () => {
    expect(saleItemsLine([])).toBe('');
    expect(saleItemsLine(null)).toBe('');
    expect(saleItemsLine(undefined)).toBe('');
  });
});
