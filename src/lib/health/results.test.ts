// results.test.ts — Lectura de los resultados de la Evaluación de salud: 3 opciones de productos
// distintos, sabores por tarjeta y «modo recomendación» cuando no se puede comprar.

import { describe, expect, it } from 'vitest';
import type { HealthVariant, ProductRecommendation } from '@/types/quiz';
import {
  isAnalyzing,
  isRecommendationMode,
  pickLine,
  selectedVariant,
  splitPicks,
  toPick,
  whatsappShareUrl,
} from './results';

function variant(id: string, over: Partial<HealthVariant> = {}): HealthVariant {
  return {
    productId: id,
    productSlug: `slug-${id}`,
    productName: `Producto ${id}`,
    price: 100,
    currencyCode: 'MXN',
    canBuy: false,
    ...over,
  };
}

function rec(id: string, over: Partial<ProductRecommendation> = {}): ProductRecommendation {
  return {
    productId: id,
    productName: `Producto ${id}`,
    productSlug: `slug-${id}`,
    price: 100,
    currencyCode: 'MXN',
    score: 0,
    matchedRules: 0,
    priority: 1,
    reason: `Motivo ${id}`,
    ...over,
  };
}

describe('toPick', () => {
  it('sin sabores, el producto recomendado es su único sabor', () => {
    const pick = toPick(rec('a', { price: 250, canBuy: true, productImage: 'https://img.test/a.png' }));
    expect(pick.key).toBe('a');
    expect(pick.title).toBe('Producto a');
    expect(pick.variants).toEqual([
      {
        productId: 'a',
        productSlug: 'slug-a',
        productName: 'Producto a',
        variantLabel: undefined,
        productImage: 'https://img.test/a.png',
        price: 250,
        currencyCode: 'MXN',
        canBuy: true,
      },
    ]);
    expect(pick.defaultProductId).toBe('a');
  });

  it('con grupo: título del grupo y todos sus sabores', () => {
    const pick = toPick(
      rec('v1', {
        groupKey: 'shake',
        groupName: 'Shake',
        variantLabel: 'Vainilla',
        variants: [variant('v1', { variantLabel: 'Vainilla' }), variant('v2', { variantLabel: 'Chocolate' })],
      }),
    );
    expect(pick.key).toBe('shake');
    expect(pick.title).toBe('Shake');
    expect(pick.variants.map((v) => v.productId)).toEqual(['v1', 'v2']);
  });

  it('si el API no repite el recomendado entre los sabores, se agrega al frente', () => {
    const pick = toPick(rec('v1', { groupKey: 'shake', variants: [variant('v2')] }));
    expect(pick.variants.map((v) => v.productId)).toEqual(['v1', 'v2']);
  });

  it('precios que llegan como texto se vuelven número y canBuy ausente es false', () => {
    const pick = toPick(
      rec('a', {
        price: '199.5' as unknown as number,
        variants: [{ ...variant('a'), price: '199.5' as unknown as number, canBuy: undefined as unknown as boolean }],
      }),
    );
    expect(pick.variants[0].price).toBe(199.5);
    expect(pick.variants[0].canBuy).toBe(false);
  });
});

describe('splitPicks', () => {
  it('separa las 3 opciones de los «también» por tier', () => {
    const { top, also } = splitPicks([
      rec('a', { tier: 'top' }),
      rec('b', { tier: 'top' }),
      rec('c', { tier: 'top' }),
      rec('d', { tier: 'also' }),
      rec('e', { tier: 'also' }),
    ]);
    expect(top.map((p) => p.key)).toEqual(['a', 'b', 'c']);
    expect(also.map((p) => p.key)).toEqual(['d', 'e']);
  });

  it('sin tier (API anterior): las 3 primeras son las opciones', () => {
    const { top, also } = splitPicks([rec('a'), rec('b'), rec('c'), rec('d')]);
    expect(top.map((p) => p.key)).toEqual(['a', 'b', 'c']);
    expect(also.map((p) => p.key)).toEqual(['d']);
  });

  it('nunca dos tarjetas del mismo producto (grupo repetido se descarta)', () => {
    const { top, also } = splitPicks([
      rec('v1', { tier: 'top', groupKey: 'shake' }),
      rec('v2', { tier: 'top', groupKey: 'shake' }),
      rec('b', { tier: 'top' }),
      rec('v3', { tier: 'also', groupKey: 'shake' }),
      rec('c', { tier: 'also' }),
    ]);
    expect(top.map((p) => p.defaultProductId)).toEqual(['v1', 'b']);
    expect(also.map((p) => p.defaultProductId)).toEqual(['c']);
  });

  it('más de 3 «top» pasan a «también»; los «también» se topan en 3', () => {
    const { top, also } = splitPicks([
      rec('a', { tier: 'top' }),
      rec('b', { tier: 'top' }),
      rec('c', { tier: 'top' }),
      rec('d', { tier: 'top' }),
      rec('e', { tier: 'also' }),
      rec('f', { tier: 'also' }),
      rec('g', { tier: 'also' }),
    ]);
    expect(top).toHaveLength(3);
    expect(also.map((p) => p.key)).toEqual(['d', 'e', 'f']);
  });

  it('sin recomendaciones no truena', () => {
    expect(splitPicks(undefined)).toEqual({ top: [], also: [] });
    expect(splitPicks([])).toEqual({ top: [], also: [] });
  });
});

describe('selectedVariant', () => {
  const pick = toPick(
    rec('v2', {
      groupKey: 'shake',
      variants: [variant('v1'), variant('v2'), variant('v3')],
    }),
  );

  it('de entrada, el sabor que propuso el motor', () => {
    expect(selectedVariant(pick).productId).toBe('v2');
    expect(selectedVariant(pick, null).productId).toBe('v2');
  });

  it('el que eligió la persona', () => {
    expect(selectedVariant(pick, 'v3').productId).toBe('v3');
  });

  it('una elección que ya no existe cae al propuesto', () => {
    expect(selectedVariant(pick, 'zzz').productId).toBe('v2');
  });
});

describe('pickLine', () => {
  it('producto con sabores: «Nombre (Sabor)»', () => {
    const pick = toPick(
      rec('v1', {
        groupKey: 'shake',
        groupName: 'Shake',
        variants: [variant('v1', { variantLabel: 'Vainilla' }), variant('v2', { variantLabel: 'Chocolate' })],
      }),
    );
    expect(pickLine(pick, pick.variants[1])).toBe('Shake (Chocolate)');
  });

  it('no repite el sabor si ya viene en el nombre', () => {
    const pick = toPick(
      rec('v1', {
        groupKey: 'shake',
        groupName: 'Shake Vainilla',
        variants: [variant('v1', { variantLabel: 'vainilla' }), variant('v2', { variantLabel: 'Chocolate' })],
      }),
    );
    expect(pickLine(pick, pick.variants[0])).toBe('Shake Vainilla');
  });

  it('producto sin sabores: su nombre', () => {
    const pick = toPick(rec('a', { productName: 'Té Verde', groupName: 'Té' }));
    expect(pickLine(pick, pick.variants[0])).toBe('Té Verde');
  });
});

describe('isRecommendationMode', () => {
  const buyable = toPick(rec('a', { canBuy: true }));
  const locked = toPick(rec('b', { canBuy: false }));
  const mixed = toPick(
    rec('v1', { groupKey: 'g', variants: [variant('v1', { canBuy: false }), variant('v2', { canBuy: true })] }),
  );

  it('nadie puede comprar nada → modo recomendación', () => {
    expect(isRecommendationMode([locked], {})).toBe(true);
  });

  it('con una opción comprable ya no es modo recomendación', () => {
    expect(isRecommendationMode([locked, buyable], {})).toBe(false);
  });

  it('depende del sabor elegido', () => {
    expect(isRecommendationMode([mixed], {})).toBe(true);
    expect(isRecommendationMode([mixed], { g: 'v2' })).toBe(false);
  });

  it('sin opciones no hay modo recomendación (es el estado vacío)', () => {
    expect(isRecommendationMode([], {})).toBe(false);
  });
});

describe('isAnalyzing / whatsappShareUrl', () => {
  it('analyzing solo con ese estado', () => {
    expect(isAnalyzing({ analysisStatus: 'analyzing' })).toBe(true);
    expect(isAnalyzing({ analysisStatus: 'ready' })).toBe(false);
    expect(isAnalyzing({})).toBe(false);
    expect(isAnalyzing(null)).toBe(false);
  });

  it('la liga de WhatsApp codifica el texto y no lleva teléfono', () => {
    expect(whatsappShareUrl('Hola, ¿me ayudas?\n• Té & café')).toBe(
      'https://wa.me/?text=Hola%2C%20%C2%BFme%20ayudas%3F%0A%E2%80%A2%20T%C3%A9%20%26%20caf%C3%A9',
    );
  });
});
