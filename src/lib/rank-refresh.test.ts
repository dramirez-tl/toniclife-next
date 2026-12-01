import { describe, expect, it } from 'vitest';
import { RANK_REFRESH_HOURS, formatRankRefreshTime, nextRankRefresh } from './rank-refresh';

// Hora del centro de México = UTC−6 todo el año (sin horario de verano desde 2022).
const centro = (iso: string) => new Date(`${iso}-06:00`);

describe('nextRankRefresh', () => {
  it('corre cada 4 horas en hora del centro: 2, 6, 10, 14, 18 y 22', () => {
    expect([...RANK_REFRESH_HOURS]).toEqual([2, 6, 10, 14, 18, 22]);
  });

  it('a media tarde es la corrida de las 18:00 de hoy', () => {
    expect(nextRankRefresh(centro('2026-11-30T17:58:20')).toISOString()).toBe(centro('2026-11-30T18:00:00').toISOString());
    expect(nextRankRefresh(centro('2026-11-30T14:00:01')).toISOString()).toBe(centro('2026-11-30T18:00:00').toISOString());
  });

  it('a la hora exacta de una corrida ya anuncia la siguiente', () => {
    expect(nextRankRefresh(centro('2026-11-30T18:00:00')).toISOString()).toBe(centro('2026-11-30T22:00:00').toISOString());
  });

  it('después de las 22:00 es mañana a las 02:00, aunque cambie el mes', () => {
    expect(nextRankRefresh(centro('2026-11-30T22:15:00')).toISOString()).toBe(centro('2026-12-01T02:00:00').toISOString());
    expect(nextRankRefresh(centro('2026-12-01T00:10:00')).toISOString()).toBe(centro('2026-12-01T02:00:00').toISOString());
  });

  it('no depende de la zona horaria de quien mira: el instante es el mismo', () => {
    // 16:30 en Tijuana (UTC−8) = 18:30 hora del centro → la siguiente es la de las 22:00 del centro.
    const now = new Date('2026-11-30T16:30:00-08:00');
    expect(nextRankRefresh(now).toISOString()).toBe(centro('2026-11-30T22:00:00').toISOString());
  });

  it('la última noche del periodo lo que sigue es el cierre de las 00:30', () => {
    expect(nextRankRefresh(centro('2026-11-30T22:15:00'), '2026-11-30').toISOString()).toBe(
      centro('2026-12-01T00:30:00').toISOString(),
    );
    // Antes de las 22:00 todavía queda una corrida normal.
    expect(nextRankRefresh(centro('2026-11-30T19:00:00'), '2026-11-30').toISOString()).toBe(
      centro('2026-11-30T22:00:00').toISOString(),
    );
    // Cualquier otra noche sigue siendo la corrida de las 02:00.
    expect(nextRankRefresh(centro('2026-11-29T23:00:00'), '2026-11-30').toISOString()).toBe(
      centro('2026-11-30T02:00:00').toISOString(),
    );
  });

  it('ignora los milisegundos', () => {
    const now = new Date(centro('2026-11-30T09:59:59').getTime() + 750);
    expect(nextRankRefresh(now).toISOString()).toBe(centro('2026-11-30T10:00:00').toISOString());
  });
});

describe('formatRankRefreshTime', () => {
  it('muestra la hora en la zona de quien mira', () => {
    const at = centro('2026-11-30T18:00:00');
    expect(formatRankRefreshTime(at, 'en-US', 'America/Mexico_City')).toBe('6:00 PM');
    expect(formatRankRefreshTime(at, 'en-US', 'America/Tijuana')).toBe('4:00 PM');
    expect(formatRankRefreshTime(at, 'en-US', 'America/New_York')).toBe('7:00 PM');
  });
});
