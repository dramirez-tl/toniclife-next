// purchase.test.ts — De la Evaluación de salud al pago: qué recuerda el navegador de la
// compra, qué falta agregar al carrito y cuándo se reabren los resultados.

import { describe, expect, it } from 'vitest';
import {
  forgetHealthPurchase,
  HEALTH_PURCHASE_DAYS,
  HEALTH_PURCHASE_KEY,
  missingFromCart,
  recallHealthPurchase,
  rememberHealthPurchase,
  RESULTS_RESTORE_DAYS,
  shouldRestoreResults,
  storedEvaluationState,
} from './purchase';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
// Datos inventados.
const SPONSOR = { number: '132681', displayName: 'Norma A.' };

describe('rememberHealthPurchase / recallHealthPurchase', () => {
  it('recuerda la evaluación y quién atendió', () => {
    const storage = memoryStorage();
    rememberHealthPurchase({ sessionToken: 'tok-1', sponsor: SPONSOR }, NOW, storage);
    expect(recallHealthPurchase(NOW + DAY, storage)).toEqual({ sessionToken: 'tok-1', sponsor: SPONSOR });
  });

  it('sin distribuidor en la evaluación se recuerda solo la evaluación', () => {
    const storage = memoryStorage();
    rememberHealthPurchase({ sessionToken: 'tok-1' }, NOW, storage);
    expect(recallHealthPurchase(NOW, storage)).toEqual({ sessionToken: 'tok-1', sponsor: null });
  });

  it('un distribuidor con número inválido no se guarda', () => {
    const storage = memoryStorage();
    rememberHealthPurchase({ sessionToken: 'tok-1', sponsor: { number: 'TL-9', displayName: 'X' } }, NOW, storage);
    expect(recallHealthPurchase(NOW, storage)?.sponsor).toBeNull();
  });

  it('sin sesión de evaluación no se guarda nada', () => {
    const storage = memoryStorage();
    rememberHealthPurchase({ sessionToken: '', sponsor: SPONSOR }, NOW, storage);
    rememberHealthPurchase({ sessionToken: null, sponsor: SPONSOR }, NOW, storage);
    rememberHealthPurchase({ sessionToken: 'x'.repeat(121), sponsor: SPONSOR }, NOW, storage);
    expect(storage.data.size).toBe(0);
  });

  it('vence a los días fijados y lo vencido se borra', () => {
    const storage = memoryStorage();
    rememberHealthPurchase({ sessionToken: 'tok-1', sponsor: SPONSOR }, NOW, storage);
    expect(recallHealthPurchase(NOW + HEALTH_PURCHASE_DAYS * DAY - 1, storage)).not.toBeNull();
    expect(recallHealthPurchase(NOW + HEALTH_PURCHASE_DAYS * DAY, storage)).toBeNull();
    expect(storage.data.has(HEALTH_PURCHASE_KEY)).toBe(false);
  });

  it('lo ilegible se borra sin romper', () => {
    const storage = memoryStorage({ [HEALTH_PURCHASE_KEY]: '{no es json' });
    expect(recallHealthPurchase(NOW, storage)).toBeNull();
    expect(storage.data.has(HEALTH_PURCHASE_KEY)).toBe(false);
  });

  it('la compra más reciente reemplaza a la anterior', () => {
    const storage = memoryStorage();
    rememberHealthPurchase({ sessionToken: 'tok-1', sponsor: SPONSOR }, NOW, storage);
    rememberHealthPurchase({ sessionToken: 'tok-2', sponsor: null }, NOW + 1, storage);
    expect(recallHealthPurchase(NOW + 2, storage)).toEqual({ sessionToken: 'tok-2', sponsor: null });
  });

  it('al crearse el pedido se olvida', () => {
    const storage = memoryStorage();
    rememberHealthPurchase({ sessionToken: 'tok-1', sponsor: SPONSOR }, NOW, storage);
    forgetHealthPurchase(storage);
    expect(recallHealthPurchase(NOW, storage)).toBeNull();
  });

  it('sin almacenamiento (navegación privada) no truena', () => {
    expect(() => rememberHealthPurchase({ sessionToken: 'tok-1' }, NOW, null)).not.toThrow();
    expect(recallHealthPurchase(NOW, null)).toBeNull();
    expect(() => forgetHealthPurchase(null)).not.toThrow();
  });

  it('un almacenamiento que falla al escribir no rompe la compra', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('cuota llena');
      },
      removeItem: () => undefined,
    };
    expect(() => rememberHealthPurchase({ sessionToken: 'tok-1' }, NOW, broken)).not.toThrow();
  });
});

describe('missingFromCart — «Comprar mis N opciones» no duplica', () => {
  const options = [{ productId: 'a' }, { productId: 'b' }, { productId: 'c' }];

  it('con el carrito vacío faltan todas', () => {
    expect(missingFromCart(options, [])).toEqual(options);
    expect(missingFromCart(options, undefined)).toEqual(options);
    expect(missingFromCart(options, null)).toEqual(options);
  });

  it('las que ya están en el carrito no se vuelven a agregar', () => {
    expect(missingFromCart(options, [{ productId: 'b', quantity: 2 }])).toEqual([{ productId: 'a' }, { productId: 'c' }]);
  });

  it('con todas en el carrito no falta ninguna', () => {
    const cart = options.map((o) => ({ ...o, quantity: 1 }));
    expect(missingFromCart(options, cart)).toEqual([]);
  });

  it('una línea en cero no cuenta como «ya está»', () => {
    expect(missingFromCart([{ productId: 'a' }], [{ productId: 'a', quantity: 0 }])).toEqual([{ productId: 'a' }]);
  });

  it('una opción repetida se agrega una sola vez', () => {
    expect(missingFromCart([{ productId: 'a' }, { productId: 'a' }], [])).toEqual([{ productId: 'a' }]);
  });
});

describe('shouldRestoreResults — los resultados sobreviven a ir a pagar y volver', () => {
  const done = { status: 'completed', engine: 'health', completedAt: new Date(NOW - DAY).toISOString() };

  it('una evaluación terminada hace poco se reabre', () => {
    expect(shouldRestoreResults(done, null, NOW)).toBe(true);
  });

  it('a medias, abandonada o del quiz anterior: no', () => {
    expect(shouldRestoreResults({ ...done, status: 'in_progress' }, null, NOW)).toBe(false);
    expect(shouldRestoreResults({ ...done, status: 'abandoned' }, null, NOW)).toBe(false);
    expect(shouldRestoreResults({ ...done, engine: undefined }, null, NOW)).toBe(false);
    expect(shouldRestoreResults(null, null, NOW)).toBe(false);
    expect(shouldRestoreResults(undefined, null, NOW)).toBe(false);
  });

  it('pasados los días fijados ya no se abre sola', () => {
    const at = (age: number) => ({ ...done, completedAt: new Date(NOW - age).toISOString() });
    expect(shouldRestoreResults(at(RESULTS_RESTORE_DAYS * DAY), null, NOW)).toBe(true);
    expect(shouldRestoreResults(at(RESULTS_RESTORE_DAYS * DAY + 1000), null, NOW)).toBe(false);
  });

  it('sin fecha (o con una ilegible) se da por reciente', () => {
    expect(shouldRestoreResults({ ...done, completedAt: undefined }, null, NOW)).toBe(true);
    expect(shouldRestoreResults({ ...done, completedAt: null }, null, NOW)).toBe(true);
    expect(shouldRestoreResults({ ...done, completedAt: 'ayer' }, null, NOW)).toBe(true);
  });

  it('la liga del MISMO distribuidor reabre; la de otro pide una evaluación nueva', () => {
    const withSponsor = { ...done, referralCode: '132681' };
    expect(shouldRestoreResults(withSponsor, '132681', NOW)).toBe(true);
    expect(shouldRestoreResults(withSponsor, '88197', NOW)).toBe(false);
    // La evaluación guardada no tenía distribuidor y la liga sí trae uno.
    expect(shouldRestoreResults(done, '132681', NOW)).toBe(false);
    // Sin número en la liga se reabre aunque la evaluación tenga distribuidor.
    expect(shouldRestoreResults(withSponsor, null, NOW)).toBe(true);
  });
});

describe('storedEvaluationState — qué ofrece la bienvenida', () => {
  it('sin evaluación guardada no ofrece nada', () => {
    expect(storedEvaluationState(false, { status: 'in_progress', engine: 'health' })).toBe('none');
  });

  it('a medias → continuar; terminada → ver resultados', () => {
    expect(storedEvaluationState(true, { status: 'in_progress', engine: 'health' })).toBe('in_progress');
    expect(storedEvaluationState(true, { status: 'completed', engine: 'health' })).toBe('completed');
  });

  it('abandonada o del quiz anterior: nada', () => {
    expect(storedEvaluationState(true, { status: 'abandoned', engine: 'health' })).toBe('none');
    expect(storedEvaluationState(true, { status: 'in_progress' })).toBe('none');
    expect(storedEvaluationState(true, { status: 'completed' })).toBe('none');
  });

  it('si el API no contestó se ofrece continuar, como siempre', () => {
    expect(storedEvaluationState(true, undefined)).toBe('in_progress');
    expect(storedEvaluationState(true, null)).toBe('in_progress');
  });
});
