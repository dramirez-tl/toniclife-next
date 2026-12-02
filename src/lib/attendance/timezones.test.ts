import { describe, expect, it } from 'vitest';
import {
  SCHEDULE_TIMEZONES,
  dateInZone,
  scheduleTimezoneLabel,
  scheduleTimezoneShort,
  timeInZone,
} from './timezones';

describe('catálogo de zonas de los horarios', () => {
  it('trae las zonas de México que se usan y no repite ninguna', () => {
    const zones = SCHEDULE_TIMEZONES.map((z) => z.zone);
    expect(zones).toContain('America/Mexico_City');
    expect(zones).toContain('America/Tijuana');
    expect(zones).toContain('America/Cancun');
    expect(zones).toContain('America/Mazatlan');
    expect(new Set(zones).size).toBe(zones.length);
  });

  it('todas las zonas las conoce el navegador', () => {
    for (const { zone } of SCHEDULE_TIMEZONES) {
      expect(timeInZone('2026-12-02T18:00:00.000Z', zone)).toMatch(/^\d{2}:\d{2}$/);
    }
  });

  it('nombra la zona en claro; sin zona no dice nada', () => {
    expect(scheduleTimezoneLabel('America/Tijuana')).toBe('Noroeste (Tijuana, Ensenada, Mexicali)');
    expect(scheduleTimezoneShort('America/Tijuana')).toBe('hora del Noroeste');
    expect(scheduleTimezoneShort('America/Cancun')).toBe('hora del Sureste');
    expect(scheduleTimezoneLabel(null)).toBe('');
    expect(scheduleTimezoneShort(undefined)).toBe('');
    // Una zona que no está en el catálogo se muestra tal cual, sin tronar.
    expect(scheduleTimezoneLabel('Europe/Madrid')).toBe('Europe/Madrid');
  });
});

describe('una checada leída en la zona del horario', () => {
  // 3-mar-2026 17:05 UTC = 11:05 del Centro = 09:05 de Ensenada = 12:05 de Cancún.
  const instant = '2026-03-03T17:05:00.000Z';

  it('la misma checada tiene distinta hora según la zona', () => {
    expect(timeInZone(instant, 'America/Mexico_City')).toBe('11:05');
    expect(timeInZone(instant, 'America/Tijuana')).toBe('09:05');
    expect(timeInZone(instant, 'America/Cancun')).toBe('12:05');
    expect(timeInZone(instant, 'America/Mazatlan')).toBe('10:05');
  });

  it('pasada la medianoche del Centro, en Ensenada sigue siendo el día anterior', () => {
    // 5-mar-2026 00:30 del Centro = 4-mar 22:30 de Ensenada.
    const late = '2026-03-05T06:30:00.000Z';
    expect(dateInZone(late, 'America/Mexico_City')).toBe('2026-03-05');
    expect(timeInZone(late, 'America/Mexico_City')).toBe('00:30');
    expect(dateInZone(late, 'America/Tijuana')).toBe('2026-03-04');
    expect(timeInZone(late, 'America/Tijuana')).toBe('22:30');
  });

  it('en verano la frontera sí cambia de hora y el Centro no', () => {
    // 15-jul-2026 16:00 UTC: Centro 10:00 (sin horario de verano), Ensenada 09:00.
    expect(timeInZone('2026-07-15T16:00:00.000Z', 'America/Mexico_City')).toBe('10:00');
    expect(timeInZone('2026-07-15T16:00:00.000Z', 'America/Tijuana')).toBe('09:00');
  });

  it('una fecha o una zona que no sirven devuelven vacío', () => {
    expect(timeInZone('no es fecha', 'America/Tijuana')).toBe('');
    expect(dateInZone(instant, 'Marte/Olimpo')).toBe('');
  });
});
