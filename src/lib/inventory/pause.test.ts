// Pausa de inventario para auditoría: textos y columnas de la pantalla.
import { describe, expect, it } from 'vitest';
import {
  canManageInventoryPause,
  lastReleaseIsRecent,
  netSold,
  pauseElapsedText,
  pauseErrorMessage,
  pauseMovementsText,
  pauseSaleKindLabel,
  pauseSoldText,
  pendingIndex,
  releaseSummaryText,
  releaseWarnings,
  shelfExpected,
} from './pause';

describe('quién puede pausar y liberar', () => {
  it('lo mismo que bloquear la caja para un conteo: inventory:update, comodines o super_admin', () => {
    expect(canManageInventoryPause(['inventory:update'], ['operaciones'])).toBe(true);
    expect(canManageInventoryPause(['inventory:*'], [])).toBe(true);
    expect(canManageInventoryPause([], ['super_admin'])).toBe(true);
    expect(canManageInventoryPause(['inventory:read'], ['supervisor_zona'])).toBe(false);
    expect(canManageInventoryPause([], [])).toBe(false);
  });
});

describe('cuánto lleva la pausa', () => {
  it('en minutos, horas o días', () => {
    expect(pauseElapsedText(0)).toBe('lleva 0 min');
    expect(pauseElapsedText(0.8)).toBe('lleva 48 min');
    expect(pauseElapsedText(1.8)).toBe('lleva 1 h 48 min');
    expect(pauseElapsedText(3)).toBe('lleva 3 h');
    expect(pauseElapsedText(24)).toBe('lleva 1 día');
    expect(pauseElapsedText(51)).toBe('lleva 2 días 3 h');
    expect(pauseElapsedText(Number.NaN)).toBe('lleva 0 min');
  });
});

describe('columnas de la tabla en pausa', () => {
  const index = pendingIndex([
    { productId: 'cafe', sold: 9, returned: 0 },
    { productId: 'crema', sold: 1, returned: 3 },
  ]);

  it('vendido en la pausa = vendido − devuelto', () => {
    expect(netSold(index.get('cafe'))).toBe(9);
    expect(netSold(index.get('crema'))).toBe(-2);
    expect(netSold(index.get('otro'))).toBe(0);
    expect(pendingIndex(undefined).size).toBe(0);
  });

  it('debe haber en anaquel = Total congelado − vendido + devuelto', () => {
    expect(shelfExpected(120, index.get('cafe'))).toBe(111);
    expect(shelfExpected(15, index.get('crema'))).toBe(17);
    expect(shelfExpected(48, index.get('otro'))).toBe(48);
  });
});

describe('textos', () => {
  it('lo vendido durante la pausa', () => {
    expect(pauseSoldText({ sales: 14, unitsSold: 37, returns: 0, unitsReturned: 0 })).toBe(
      '14 ventas · 37 piezas',
    );
    expect(pauseSoldText({ sales: 1, unitsSold: 1, returns: 1, unitsReturned: 3 })).toBe(
      '1 venta · 1 pieza y 1 devolución · 3 piezas',
    );
    expect(pauseSoldText({ sales: 0, unitsSold: 0, returns: 0, unitsReturned: 0 })).toBe(
      'todavía no hay ventas',
    );
  });

  it('de dónde viene cada renglón', () => {
    expect(pauseSaleKindLabel({ kind: 'sale', sourceType: 'pos_sale' })).toBe('Venta de caja');
    expect(pauseSaleKindLabel({ kind: 'sale', sourceType: 'order' })).toBe(
      'Pedido en línea entregado en mostrador',
    );
    expect(pauseSaleKindLabel({ kind: 'return', sourceType: 'pos_sale' })).toBe(
      'Devolución (venta cancelada)',
    );
  });

  it('resumen de lo que hará la liberación', () => {
    expect(releaseSummaryText({ sales: 14, returns: 0, unitsOut: 37, unitsIn: 0 })).toBe(
      'Se van a descontar 37 piezas de 14 ventas.',
    );
    expect(releaseSummaryText({ sales: 3, returns: 1, unitsOut: 20, unitsIn: 3 })).toBe(
      'Se van a descontar 20 piezas de 3 ventas y a regresar 3 piezas de 1 devolución.',
    );
    expect(releaseSummaryText({ sales: 0, returns: 1, unitsOut: 0, unitsIn: 1 })).toBe(
      'Se va a regresar 1 pieza de 1 devolución.',
    );
    expect(releaseSummaryText({ sales: 0, returns: 0, unitsOut: 0, unitsIn: 0 })).toBe(
      'No hubo ventas durante la pausa: al liberar no se descuenta nada.',
    );
  });

  // Operaciones (10-dic-2026): las entradas y salidas sí se registran en la pausa.
  it('entradas y salidas registradas durante la pausa', () => {
    expect(pauseMovementsText({ entries: 1, exits: 0 })).toBe('1 entrada');
    expect(pauseMovementsText({ entries: 0, exits: 2 })).toBe('2 salidas');
    expect(pauseMovementsText({ entries: 3, exits: 1 })).toBe('3 entradas y 1 salida');
    // También los traspasos que se reciben con la sucursal en pausa.
    expect(pauseMovementsText({ transfersIn: 1 })).toBe('1 traspaso recibido');
    expect(pauseMovementsText({ entries: 1, transfersIn: 2 })).toBe('1 entrada y 2 traspasos recibidos');
    expect(pauseMovementsText({ entries: 1, exits: 2, transfersIn: 1 })).toBe(
      '1 entrada, 2 salidas y 1 traspaso recibido',
    );
    // Y los que se envían desde la sucursal en pausa.
    expect(pauseMovementsText({ transfersOut: 2 })).toBe('2 traspasos enviados');
    expect(pauseMovementsText({ entries: 1, exits: 2, transfersIn: 1, transfersOut: 1 })).toBe(
      '1 entrada, 2 salidas, 1 traspaso recibido y 1 traspaso enviado',
    );
    // Sin movimientos, o con un servidor que todavía no los informa, no se dice nada.
    expect(pauseMovementsText({ entries: 0, exits: 0 })).toBeNull();
    expect(pauseMovementsText({})).toBeNull();
    expect(pauseMovementsText(null)).toBeNull();
    // El resumen guardado de la última pausa llega como objeto libre.
    expect(pauseMovementsText({ entries: '2', exits: null, movements: 4 } as Record<string, unknown>)).toBe(
      '2 entradas',
    );
  });

  it('avisos antes de liberar: faltantes y Total que cambió en la pausa', () => {
    expect(
      releaseWarnings({
        shortages: [
          { productId: 'p', code: '8001', name: 'Té', sourceNumber: '901-0002', need: 2, before: 1 },
        ],
        drift: [{ productId: 'c', code: '9019', name: 'Café', atPause: 120, now: 119 }],
      }),
    ).toEqual([
      '8001 Té: la venta 901-0002 lleva 2 y solo quedan 1; se descontará hasta 0.',
      '9019 Café: el Total era 120 al pausar y ahora es 119; algo lo movió durante la pausa.',
    ]);
    expect(releaseWarnings({ shortages: [], drift: [] })).toEqual([]);
  });

  it('aviso cuando el Total no cuadra con lo registrado en la pausa', () => {
    expect(
      releaseWarnings({
        shortages: [],
        drift: [
          // Entró 5 y salió 2 (debería haber 123) y hay 122: algo más lo movió.
          { productId: 'c', code: '9019', name: 'Café', atPause: 120, expected: 123, now: 122 },
          // Sin entradas ni salidas: el aviso de siempre.
          { productId: 't', code: '8001', name: 'Té', atPause: 6, expected: 6, now: 5 },
        ],
      }),
    ).toEqual([
      '9019 Café: con lo registrado en la pausa (entradas, salidas y traspasos) debería haber 123 y hay 122; algo más lo movió.',
      '8001 Té: el Total era 6 al pausar y ahora es 5; algo lo movió durante la pausa.',
    ]);
  });
});

describe('mensajes del servidor', () => {
  it('usa el motivo que manda el API; si no hay, el de respaldo', () => {
    const err = { response: { data: { code: 'INVENTORY_PAUSE_FULFILLMENT_BRANCH', message: 'Esta sucursal surte pedidos.' } } };
    expect(pauseErrorMessage(err, 'No se pudo')).toBe('Esta sucursal surte pedidos.');
    expect(pauseErrorMessage({ response: { data: { message: ['uno', 'dos'] } } }, 'No se pudo')).toBe('uno');
    expect(pauseErrorMessage(new Error('red'), 'No se pudo')).toBe('No se pudo');
    expect(pauseErrorMessage(null, 'No se pudo')).toBe('No se pudo');
  });
});

describe('última pausa liberada', () => {
  const now = new Date('2026-12-08T20:00:00.000Z');
  it('se muestra durante un día', () => {
    expect(lastReleaseIsRecent('2026-12-08T18:00:00.000Z', now)).toBe(true);
    expect(lastReleaseIsRecent('2026-12-07T19:00:00.000Z', now)).toBe(false);
    expect(lastReleaseIsRecent(null, now)).toBe(false);
    expect(lastReleaseIsRecent('no es fecha', now)).toBe(false);
  });
});
