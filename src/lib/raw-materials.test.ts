import { describe, expect, it } from 'vitest';
import {
  bigUnit,
  captureUnits,
  costToBase,
  daysBetween,
  expiryInfo,
  formatDay,
  formatMoney,
  formatQuantity,
  formatSigned,
  formatUnitCost,
  isIsoDay,
  isRawMigrationPending,
  parseAmount,
  quantityParts,
  quantityProblem,
  rawErrorCode,
  rawErrorMessage,
  rawPermissions,
  toBase,
} from './raw-materials';

describe('unidades de captura', () => {
  it('los gramos se capturan en kilos o gramos; los mililitros en litros o mililitros; las piezas solo en piezas', () => {
    expect(captureUnits('g')).toEqual([
      { value: 'kg', factor: 1000 },
      { value: 'g', factor: 1 },
    ]);
    expect(captureUnits('ml').map((u) => u.value)).toEqual(['L', 'ml']);
    expect(captureUnits('pza')).toEqual([{ value: 'pza', factor: 1 }]);
    expect(bigUnit('g').value).toBe('kg');
    expect(bigUnit('pza').factor).toBe(1);
  });

  it('convierte lo capturado a la unidad base sin basura de decimales', () => {
    expect(toBase(25, 1000)).toBe(25000);
    expect(toBase(0.1 + 0.2, 1000)).toBe(300);
    expect(toBase(1.0005, 1000)).toBe(1000.5);
    expect(toBase(12.3456, 1)).toBe(12.346);
  });

  it('el costo por kilo se guarda por gramo, a 6 decimales', () => {
    expect(costToBase(350.5, 1000)).toBe(0.3505);
    expect(costToBase(1, 3)).toBe(0.333333);
    expect(costToBase(12, 1)).toBe(12);
  });
});

describe('parseAmount', () => {
  it('acepta miles con coma, espacios y punto decimal', () => {
    expect(parseAmount('1,250.5')).toBe(1250.5);
    expect(parseAmount(' 12 ')).toBe(12);
    expect(parseAmount('.5')).toBe(0.5);
    expect(parseAmount('12.')).toBe(12);
    expect(parseAmount('0')).toBe(0);
    expect(parseAmount(7)).toBe(7);
  });

  it('rechaza lo que no es un número o es negativo', () => {
    for (const bad of ['', '  ', 'abc', '12kg', '-5', '1.2.3', '1e5', null, undefined, -1, Number.NaN]) {
      expect(parseAmount(bad)).toBeNull();
    }
  });
});

describe('quantityProblem', () => {
  it('pide una cantidad mayor que cero', () => {
    expect(quantityProblem(null, 'g')).toBe('Escribe la cantidad.');
    expect(quantityProblem(0, 'g')).toBe('La cantidad debe ser mayor que cero.');
    expect(quantityProblem(0.001, 'g')).toBeNull();
    expect(quantityProblem(25000, 'g')).toBeNull();
  });

  it('en un inventario el cero sí se acepta', () => {
    expect(quantityProblem(0, 'pza', true)).toBeNull();
    expect(quantityProblem(null, 'pza', true)).toBe('Escribe la cantidad.');
  });

  it('las piezas van en enteros y nada pasa de tres decimales', () => {
    expect(quantityProblem(1.5, 'pza')).toBe('Las piezas van en números enteros.');
    expect(quantityProblem(12, 'pza')).toBeNull();
    expect(quantityProblem(1.2345, 'g')).toBe('El mínimo es una milésima de gramo.');
    expect(quantityProblem(1.2345, 'ml')).toBe('El mínimo es una milésima de mililitro.');
    expect(quantityProblem(1.234, 'ml')).toBeNull();
    expect(quantityProblem(1_000_000_000, 'g')).toBe('La cantidad es demasiado grande.');
  });
});

describe('cómo se muestran las cantidades', () => {
  it('pasa de mil: agrega el equivalente en kilos o litros', () => {
    expect(formatQuantity(25000, 'g')).toBe('25,000 g (25 kg)');
    expect(formatQuantity(1500, 'ml')).toBe('1,500 ml (1.5 L)');
    expect(formatQuantity(350, 'g')).toBe('350 g');
    expect(formatQuantity(12000, 'pza')).toBe('12,000 pza');
    expect(quantityParts(25000, 'g')).toEqual({ main: '25,000 g', alt: '25 kg' });
    expect(quantityParts(999.5, 'ml')).toEqual({ main: '999.5 ml', alt: null });
  });

  it('con signo para kardex y diferencias', () => {
    expect(formatSigned(2500, 'g')).toBe('+2,500 g');
    expect(formatSigned(-300, 'ml')).toBe('−300 ml');
    expect(formatSigned(0, 'pza')).toBe('0 pza');
  });

  it('el costo se muestra por kilo, litro o pieza', () => {
    expect(formatUnitCost(0.3505, 'g', 'MXN')).toBe('$350.50 / kg');
    expect(formatUnitCost(0.012, 'ml', 'USD')).toBe('$12.00 / L');
    expect(formatUnitCost(4.5, 'pza', 'MXN')).toBe('$4.50 / pza');
    expect(formatUnitCost(null, 'g', 'MXN')).toBe('Sin costo');
  });

  it('los importes llevan el signo de pesos y la moneda aparte, también en dólares', () => {
    expect(formatMoney(1234.5, 'MXN')).toBe('$1,234.50 MXN');
    expect(formatMoney(80, 'USD')).toBe('$80.00 USD');
    expect(formatMoney(-15.5, 'MXN')).toBe('−$15.50 MXN');
    expect(formatMoney(null, 'MXN')).toBe('—');
  });
});

describe('fechas', () => {
  it('una fecha de calendario no se recorre por la zona horaria', () => {
    expect(formatDay('2027-06-15')).toBe('15-jun-2027');
    expect(formatDay('2026-12-01')).toBe('1-dic-2026');
    expect(formatDay(null)).toBe('—');
    expect(formatDay('sin fecha')).toBe('sin fecha');
  });

  it('isIsoDay rechaza fechas que no existen', () => {
    expect(isIsoDay('2027-02-28')).toBe(true);
    expect(isIsoDay('2028-02-29')).toBe(true);
    expect(isIsoDay('2027-02-29')).toBe(false);
    expect(isIsoDay('2027-13-01')).toBe(false);
    expect(isIsoDay('15/06/2027')).toBe(false);
    expect(isIsoDay('1999-01-01')).toBe(false);
  });

  it('daysBetween cuenta días de calendario', () => {
    expect(daysBetween('2026-12-10', '2026-12-10')).toBe(0);
    expect(daysBetween('2026-12-10', '2027-01-09')).toBe(30);
    expect(daysBetween('2026-12-10', '2026-12-01')).toBe(-9);
    expect(daysBetween('2026-12-10', 'x')).toBeNull();
  });

  it('el aviso de caducidad dice cuánto falta o cuánto pasó', () => {
    expect(expiryInfo('expired', -9)).toEqual({ label: 'Caducó hace 9 días', tone: 'danger' });
    expect(expiryInfo('expired', -1).label).toBe('Caducó hace 1 día');
    expect(expiryInfo('soon', 0).label).toBe('Caduca hoy');
    expect(expiryInfo('soon', 1).label).toBe('Caduca en 1 día');
    expect(expiryInfo('warn', 75)).toEqual({ label: 'Caduca en 75 días', tone: 'notice' });
    expect(expiryInfo('ok', 400).tone).toBe('ok');
    expect(expiryInfo('none', null).label).toBe('Sin caducidad');
  });
});

describe('errores del API', () => {
  const error = (status: number, data: unknown) => ({ response: { status, data } });

  it('toma el mensaje del servidor (texto o el primero de la lista)', () => {
    expect(rawErrorMessage(error(409, { message: 'No alcanza la existencia de un lote.' }), 'x')).toBe(
      'No alcanza la existencia de un lote.',
    );
    expect(rawErrorMessage(error(400, { message: ['La fecha debe venir como AAAA-MM-DD.', 'otro'] }), 'x')).toBe(
      'La fecha debe venir como AAAA-MM-DD.',
    );
    expect(rawErrorMessage(error(403, {}), 'x')).toBe('Tu usuario no tiene permiso para esto.');
    expect(rawErrorMessage(new Error('Network Error'), 'No se pudo guardar')).toBe('No se pudo guardar');
    expect(rawErrorMessage(null, 'No se pudo guardar')).toBe('No se pudo guardar');
  });

  it('reconoce el módulo sin habilitar (falta la migración)', () => {
    expect(isRawMigrationPending(error(503, { code: 'RAW_MATERIALS_MIGRATION_PENDING' }))).toBe(true);
    expect(isRawMigrationPending(error(503, { code: 'OTRA_COSA' }))).toBe(false);
    expect(isRawMigrationPending(error(500, { code: 'RAW_MATERIALS_MIGRATION_PENDING' }))).toBe(false);
    expect(rawErrorCode(error(409, { code: 'RAW_MATERIAL_COUNT_CHANGED' }))).toBe('RAW_MATERIAL_COUNT_CHANGED');
    expect(rawErrorCode(error(409, {}))).toBeNull();
  });
});

describe('permisos', () => {
  it('cada permiso habilita solo lo suyo', () => {
    expect(rawPermissions(['raw_materials:read'], ['laboratorio'])).toEqual({
      read: true,
      move: false,
      manage: false,
      adjust: false,
    });
    expect(rawPermissions(['raw_materials:read', 'raw_materials:move', 'raw_materials:manage'], ['materia_prima'])).toEqual({
      read: true,
      move: true,
      manage: true,
      adjust: false,
    });
  });

  it('super_admin y los comodines lo pueden todo', () => {
    const all = { read: true, move: true, manage: true, adjust: true };
    expect(rawPermissions([], ['super_admin'])).toEqual(all);
    expect(rawPermissions(['raw_materials:*'], [])).toEqual(all);
    expect(rawPermissions(['*'], [])).toEqual(all);
    expect(rawPermissions(['inventory:*'], ['almacen'])).toEqual({
      read: false,
      move: false,
      manage: false,
      adjust: false,
    });
  });
});
