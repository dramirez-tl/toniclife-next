import { describe, expect, it } from 'vitest';
import type { CommissionSummary, SummaryByCurrency } from '@/types/treasury';
import { agreementsHint, amountWithoutCode, commissionTotals } from './commission-totals';

const currency = (code: string, over: Partial<SummaryByCurrency> = {}): SummaryByCurrency => ({
  currency: code,
  rows: 1,
  subtotal: '0',
  iva: '0',
  ivaWithholding: '0',
  isr: '0',
  resico: '0',
  fiscalWithheld: '0',
  net: '0',
  companyWithheld: '0',
  companyWithheldProjected: '0',
  toDisperse: '0',
  ...over,
});

const summary = (over: Partial<CommissionSummary>): CommissionSummary =>
  ({
    period: { id: 'p', name: 'NOVIEMBRE 2026', isClosed: true },
    byCurrency: [],
    byStage: {},
    byRegime: [],
    readiness: { readyCount: 0, blockedCount: 0, blockedAmountByCurrency: [], blockers: [] },
    missingFx: [],
    allNoTax: false,
    ...over,
  }) as unknown as CommissionSummary;

describe('totales del periodo por moneda', () => {
  it('toma la moneda de pago cuando el servidor la manda y pone MXN primero', () => {
    const totals = commissionTotals(
      summary({
        byCurrency: [currency('MXN', { rows: 9 })],
        byPayoutCurrency: [currency('USD'), currency('GTQ'), currency('MXN', { rows: 2396 }), currency('COP')],
      }),
    );
    expect(totals.byPayoutCurrency).toBe(true);
    expect(totals.rows.map((r) => r.currency)).toEqual(['MXN', 'COP', 'GTQ', 'USD']);
    expect(totals.rows[0].count).toBe(2396);
  });

  it('con un servidor anterior usa la moneda guardada', () => {
    const totals = commissionTotals(summary({ byCurrency: [currency('MXN', { rows: 7 })] }));
    expect(totals.byPayoutCurrency).toBe(false);
    expect(totals.rows).toHaveLength(1);
    expect(totals.rows[0].count).toBe(7);
  });

  it('convierte los importes (llegan como texto) y junta el convenio aplicado con el que falta', () => {
    const [row] = commissionTotals(
      summary({
        byPayoutCurrency: [
          currency('MXN', {
            subtotal: '13660334.96',
            iva: '929436.15',
            ivaWithholding: '596897.04',
            isr: '698445.35',
            resico: '29382.51',
            fiscalWithheld: '1324724.90',
            net: '13265046.21',
            companyWithheld: '100.50',
            companyWithheldProjected: '250.25',
            toDisperse: '13264695.46',
            missingRate: 3,
          }),
        ],
      }),
    ).rows;
    expect(row.subtotal).toBe(13660334.96);
    expect(row.fiscalWithheld).toBe(1324724.9);
    expect(row.agreementsApplied).toBe(100.5);
    expect(row.agreementsProjected).toBe(250.25);
    expect(row.agreements).toBe(350.75);
    expect(row.toDisperse).toBe(13264695.46);
    expect(row.missingRate).toBe(3);
  });

  it('sin importes no truena: todo en cero', () => {
    const [row] = commissionTotals(
      summary({ byPayoutCurrency: [{ currency: 'COP', rows: 1 } as unknown as SummaryByCurrency] }),
    ).rows;
    expect(row).toMatchObject({ subtotal: 0, iva: 0, isr: 0, agreements: 0, toDisperse: 0, missingRate: 0 });
  });

  it('periodo abierto = cifras estimadas; cerrado = definitivas', () => {
    const open = { id: 'p', name: 'DICIEMBRE 2026', isClosed: false } as CommissionSummary['period'];
    expect(commissionTotals(summary({ period: open })).estimated).toBe(true);
    expect(commissionTotals(summary({})).estimated).toBe(false);
  });

  it('sin comisiones no hay renglones', () => {
    expect(commissionTotals(summary({})).rows).toEqual([]);
  });
});

describe('importe sin repetir el código de la moneda', () => {
  it('los pesos conservan su signo', () => {
    expect(amountWithoutCode(13265046.13, 'MXN')).toBe('$13,265,046.13');
  });

  it('en otra moneda quita el código que ya dice el renglón', () => {
    expect(amountWithoutCode(1691.33, 'GTQ')).not.toMatch(/GTQ/);
    expect(amountWithoutCode(1691.33, 'GTQ')).toMatch(/1,691\.33/);
    expect(amountWithoutCode(42359, 'COP')).not.toMatch(/COP/);
    expect(amountWithoutCode(42359, 'COP')).toMatch(/42,359/);
  });

  it('con un código que no es ISO (filas migradas) también lo quita', () => {
    expect(amountWithoutCode(1500, 'GUA')).toMatch(/1,500/);
    expect(amountWithoutCode(1500, 'GUA')).not.toMatch(/GUA/);
  });

  it('nunca devuelve vacío', () => {
    expect(amountWithoutCode(0, 'USD')).toMatch(/0/);
  });
});

describe('ayuda de la columna Convenios', () => {
  it('con convenios por aplicar dice cuánto falta y cuánto ya se aplicó', () => {
    const text = agreementsHint({ currency: 'MXN', agreementsApplied: 100, agreementsProjected: 250 });
    expect(text).toContain('$250.00 por aplicar al pagar');
    expect(text).toContain('$100.00 aplicados');
  });

  it('solo aplicados', () => {
    expect(agreementsHint({ currency: 'MXN', agreementsApplied: 100, agreementsProjected: 0 })).toBe('Aplicados al pagar');
  });

  it('sin convenios', () => {
    expect(agreementsHint({ currency: 'MXN', agreementsApplied: 0, agreementsProjected: 0 })).toBe(
      'Sin convenios en el periodo',
    );
  });
});
