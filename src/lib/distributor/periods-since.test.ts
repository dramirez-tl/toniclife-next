import { describe, expect, it } from 'vitest';
import { periodsSince } from './periods-since';

// Como llegan de GET /mlm/periods (del más reciente al más antiguo).
const PERIODS = [
  { id: 'dic', name: 'DICIEMBRE 2026', startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-31T00:00:00.000Z', isCurrent: true },
  { id: 'nov', name: 'NOVIEMBRE 2026', startDate: '2026-11-01T00:00:00.000Z', endDate: '2026-11-30T00:00:00.000Z' },
  { id: 'oct', name: 'OCTUBRE 2026', startDate: '2026-09-26T00:00:00.000Z', endDate: '2026-10-31T00:00:00.000Z' },
  { id: 'sep', name: 'SEPTIEMBRE 2026', startDate: '2026-08-26T00:00:00.000Z', endDate: '2026-09-25T00:00:00.000Z' },
];
const ids = (list: Array<{ id: string }>) => list.map((p) => p.id);

describe('periodsSince: el selector de periodo solo desde que la persona arrancó', () => {
  it('quien se registró el 8-dic solo ve DICIEMBRE 2026 (el caso que pidió Sistemas)', () => {
    expect(ids(periodsSince(PERIODS, '2026-12-08'))).toEqual(['dic']);
    // Si ya compró, el API manda el inicio de su periodo: mismo resultado.
    expect(ids(periodsSince(PERIODS, '2026-12-01'))).toEqual(['dic']);
  });

  it('entra el periodo en que cae la fecha, también en sus orillas', () => {
    // Último día de noviembre: noviembre sí.
    expect(ids(periodsSince(PERIODS, '2026-11-30'))).toEqual(['dic', 'nov']);
    // Primer día de octubre (régimen 26 → 25: empezó el 26-sep).
    expect(ids(periodsSince(PERIODS, '2026-09-26'))).toEqual(['dic', 'nov', 'oct']);
    // Un día antes todavía es septiembre.
    expect(ids(periodsSince(PERIODS, '2026-09-25'))).toEqual(['dic', 'nov', 'oct', 'sep']);
  });

  it('conserva el orden y los objetos tal como llegaron', () => {
    const out = periodsSince(PERIODS, '2026-11-15');
    expect(out).toEqual([PERIODS[0], PERIODS[1]]);
    expect(out[0]).toBe(PERIODS[0]);
  });

  it('quien lleva años (o tiene una fecha anterior a la tabla) ve todos', () => {
    expect(periodsSince(PERIODS, '2009-11-13')).toEqual(PERIODS);
    expect(periodsSince(PERIODS, '1901-11-10')).toEqual(PERIODS);
  });

  it('sin fecha de arranque no esconde nada: perfil cargando, API anterior o dato roto', () => {
    expect(periodsSince(PERIODS, undefined)).toBe(PERIODS);
    expect(periodsSince(PERIODS, null)).toBe(PERIODS);
    expect(periodsSince(PERIODS, '')).toBe(PERIODS);
    expect(periodsSince(PERIODS, 'ayer')).toBe(PERIODS);
  });

  it('acepta la fecha con hora y los periodos en snake_case', () => {
    expect(ids(periodsSince(PERIODS, '2026-12-08T15:30:00.000Z'))).toEqual(['dic']);
    const snake = [
      { id: 'dic', end_date: '2026-12-31' },
      { id: 'nov', end_date: '2026-11-30' },
    ];
    expect(ids(periodsSince(snake, '2026-12-08'))).toEqual(['dic']);
  });

  it('un periodo sin fecha de fin se queda; y el selector nunca queda vacío', () => {
    const raros = [{ id: 'sin-fin' }, { id: 'nov', endDate: '2026-11-30' }];
    expect(ids(periodsSince(raros, '2026-12-08'))).toEqual(['sin-fin']);
    // Fecha de arranque posterior a todos los periodos: lista completa.
    expect(periodsSince(PERIODS, '2027-06-01')).toBe(PERIODS);
    expect(periodsSince([], '2026-12-08')).toEqual([]);
  });
});
