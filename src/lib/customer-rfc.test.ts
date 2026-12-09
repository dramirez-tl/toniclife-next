import { describe, expect, it } from 'vitest';
import {
  canSeeRfcInList,
  isBilledToOther,
  isRfcUnsupportedError,
  lacksOwnRfc,
  rfcLineCaption,
  rfcLines,
  rfcListParams,
  rfcSharedLabel,
  rfcSharedTitle,
} from './customer-rfc';

// El RFC en Admin › Usuarios › «Distribuidores y clientes» (Sistemas, 3-dic-2026).
// Los RFC de estas pruebas son inventados: no son de nadie.

const PERSONA = 'GOLA850101AB1';
const LIDER = 'PERL700315QX2';

describe('quién ve la columna RFC', () => {
  it('quien edita fichas o trabaja datos fiscales', () => {
    expect(canSeeRfcInList(['tesoreria'], ['customers:read', 'commissions:validate'])).toBe(true);
    expect(canSeeRfcInList(['contabilidad'], ['customers:read', 'billing:manage'])).toBe(true);
    expect(canSeeRfcInList(['call_center'], ['customers:read', 'customers:update'])).toBe(true);
    expect(canSeeRfcInList(['administrador'], ['customers:*'])).toBe(true);
    expect(canSeeRfcInList(['super_admin'], [])).toBe(true);
  });

  it('con solo lectura de clientes, también ("que la vean todos", Diego 3-dic-2026)', () => {
    expect(canSeeRfcInList(['comercial'], ['customers:read'])).toBe(true);
    expect(canSeeRfcInList(['operaciones'], ['customers:read', 'billing:read'])).toBe(true);
  });

  it('sin lectura de clientes, no', () => {
    expect(canSeeRfcInList(['almacen'], ['inventory:read'])).toBe(false);
    expect(canSeeRfcInList([], [])).toBe(false);
  });
});

describe('parámetros de la lista', () => {
  it('sin permiso no se manda ninguno (el API rechaza los que no conoce)', () => {
    expect(rfcListParams({ enabled: false, rfc: PERSONA, onlyRepeated: true })).toEqual({});
  });

  it('con permiso siempre pide la columna y suma los filtros activos', () => {
    expect(rfcListParams({ enabled: true })).toEqual({ includeRfc: true });
    expect(rfcListParams({ enabled: true, rfc: PERSONA })).toEqual({ includeRfc: true, rfc: PERSONA });
    expect(rfcListParams({ enabled: true, rfc: '', onlyRepeated: true })).toEqual({ includeRfc: true, rfcRepeated: true });
  });
});

describe('lo que se enseña en la celda', () => {
  it('el RFC de la ficha con su señal de repetido', () => {
    expect(rfcLines({ rfc: PERSONA, payrollRfc: null, rfcSharedCount: 2, payrollRfcSharedCount: 0 })).toEqual([
      { kind: 'ficha', value: PERSONA, shared: 2 },
    ]);
  });

  it('el de nómina solo cuando es otro', () => {
    expect(rfcLines({ rfc: LIDER, payrollRfc: PERSONA, rfcSharedCount: 14, payrollRfcSharedCount: 0 })).toEqual([
      { kind: 'ficha', value: LIDER, shared: 14 },
      { kind: 'nomina', value: PERSONA, shared: 0 },
    ]);
    expect(rfcLines({ rfc: PERSONA, payrollRfc: PERSONA, rfcSharedCount: 0, payrollRfcSharedCount: 5 })).toEqual([
      { kind: 'ficha', value: PERSONA, shared: 0 },
    ]);
    expect(rfcLines({ rfc: null, payrollRfc: PERSONA, payrollRfcSharedCount: 1 })).toEqual([{ kind: 'nomina', value: PERSONA, shared: 1 }]);
  });

  it('sin RFC (o con un servidor que no lo manda) no hay nada que enseñar', () => {
    expect(rfcLines({ rfc: null })).toEqual([]);
    expect(rfcLines({ rfc: '  ', payrollRfc: '' })).toEqual([]);
    // Sin conteos: el RFC se ve, sin señal de repetido.
    expect(rfcLines({ rfc: PERSONA })).toEqual([{ kind: 'ficha', value: PERSONA, shared: 0 }]);
  });

  it('cuando el RFC de la ficha es de OTRA persona se dice «Se le factura a» y el propio va primero', () => {
    // Caso del 8-dic-2026: se le factura a su líder (en 125 cuentas) y tiene su RFC propio para el recibo.
    const both = rfcLines({ rfc: LIDER, rfcOwner: 'other', payrollRfc: PERSONA, rfcSharedCount: 125, payrollRfcSharedCount: 0 });
    expect(both).toEqual([
      { kind: 'nomina', value: PERSONA, shared: 0 },
      { kind: 'ficha', value: LIDER, shared: 125, owner: 'other' },
    ]);
    expect(both.map((l) => rfcLineCaption(l, both))).toEqual(['RFC propio', 'Se le factura a']);
    expect(isBilledToOther(both[1])).toBe(true);
    expect(rfcSharedTitle(both[1])).toBe(
      'Las compras de esta cuenta se facturan a este RFC, que no es el del distribuidor. También está en otras 125 cuentas. Tócalo para verlas juntas.',
    );
    expect(lacksOwnRfc({ rfc: LIDER, rfcOwner: 'other', payrollRfc: PERSONA })).toBe(false);

    // Se le factura a otra persona y no hay RFC propio: Tesorería no puede timbrarle.
    const only = rfcLines({ rfc: LIDER, rfcOwner: 'other', payrollRfc: null, rfcSharedCount: 1 });
    expect(only.map((l) => rfcLineCaption(l, only))).toEqual(['Se le factura a']);
    expect(lacksOwnRfc({ rfc: LIDER, rfcOwner: 'other', payrollRfc: null })).toBe(true);
    expect(rfcSharedTitle(only[0])).toMatch(/También está en otra cuenta\./);
  });

  it('si el RFC de la ficha es suyo o no se sabe, se ve como siempre', () => {
    const own = rfcLines({ rfc: PERSONA, rfcOwner: 'own', rfcSharedCount: 2 });
    expect(own).toEqual([{ kind: 'ficha', value: PERSONA, shared: 2, owner: 'own' }]);
    expect(rfcLineCaption(own[0], own)).toBeNull();
    expect(isBilledToOther(own[0])).toBe(false);
    expect(lacksOwnRfc({ rfc: PERSONA, rfcOwner: 'own' })).toBe(false);

    const unknown = rfcLines({ rfc: LIDER, rfcOwner: 'unknown', payrollRfc: PERSONA });
    expect(unknown.map((l) => l.kind)).toEqual(['ficha', 'nomina']);
    expect(unknown.map((l) => rfcLineCaption(l, unknown))).toEqual([null, 'Nómina']);
    expect(lacksOwnRfc({ rfc: LIDER, rfcOwner: 'unknown' })).toBe(false);

    // Servidor anterior (no dice de quién es): igual que antes.
    const old = rfcLines({ rfc: LIDER, payrollRfc: PERSONA });
    expect(old.map((l) => rfcLineCaption(l, old))).toEqual([null, 'Nómina']);
    expect(rfcSharedTitle({ kind: 'ficha', value: LIDER, shared: 3 })).toBe(
      'Este RFC también está en otras 3 cuentas. Tócalo para verlas juntas.',
    );
  });

  it('la señal dice en cuántas cuentas más está', () => {
    expect(rfcSharedLabel(1)).toBe('También en 1 cuenta');
    expect(rfcSharedLabel(3)).toBe('También en 3 cuentas');
    expect(rfcSharedLabel(1250)).toBe('También en 1,250 cuentas');
    expect(rfcSharedTitle({ kind: 'ficha', value: PERSONA, shared: 1 })).toBe('Este RFC también está en otra cuenta. Tócalo para verlas juntas.');
    expect(rfcSharedTitle({ kind: 'nomina', value: PERSONA, shared: 4 })).toBe(
      'Este RFC de nómina también está en otras 4 cuentas. Tócalo para verlas juntas.',
    );
  });
});

describe('servidor anterior a este cambio', () => {
  it('reconoce el rechazo de los parámetros que no conoce', () => {
    expect(isRfcUnsupportedError('property includeRfc should not exist')).toBe(true);
    expect(isRfcUnsupportedError(['property rfcRepeated should not exist'])).toBe(true);
    expect(isRfcUnsupportedError('property rfc should not exist')).toBe(true);
    expect(isRfcUnsupportedError('Tu cuenta no puede consultar el RFC en el listado de clientes.')).toBe(false);
    expect(isRfcUnsupportedError('Network Error')).toBe(false);
    expect(isRfcUnsupportedError(undefined)).toBe(false);
  });
});
