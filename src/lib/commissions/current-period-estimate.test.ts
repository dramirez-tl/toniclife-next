import { describe, expect, it } from 'vitest';
import type { Commission, CommissionSummary } from '@/types/commissions';
import {
  currentPeriodEstimate,
  homeCommissionTile,
  knownTaxRegime,
  lastCalculationAt,
  toAmount,
} from '@/lib/commissions/current-period-estimate';

const row = (over: Partial<Commission> = {}): Commission => ({
  id: 'c1',
  customerId: 'cu1',
  customerName: 'Distribuidor de prueba',
  periodId: 'p76',
  periodCode: '12-2026',
  commissionType: 'mlm',
  subtotalEarnings: '18227.80',
  taxRegime: 'RESICO',
  isrAmount: '0.00',
  ivaAmount: '2916.45',
  ivaWithholding: '1944.30',
  resicoAmount: '227.85',
  totalAmount: '18972.10',
  currencyCode: 'MXN',
  status: 'calculated',
  createdAt: '2026-12-07T16:00:16.610Z',
  ...over,
});

const summary = (over: Partial<CommissionSummary> = {}): CommissionSummary => ({
  mlmCommissionsMxn: '18227.80',
  cedeaBonusesMxn: '0.00',
  autoBonusesMxn: '0.00',
  adjustmentsMxn: '0.00',
  totalSubtotalMxn: '18227.80',
  totalRetentions: '2172.15',
  totalIva: '2916.45',
  totalIvaWithholding: '1944.30',
  totalIsr: '0.00',
  totalResico: '227.85',
  totalNetMxn: '18972.10',
  transactionCount: 1,
  ...over,
});

describe('Comisión del periodo en curso: al último cálculo', () => {
  it('toma el neto, el subtotal y los impuestos tal como los manda el API', () => {
    const e = currentPeriodEstimate({ data: [row()], summary: summary() });
    expect(e.exists).toBe(true);
    expect(e.net).toBe(18972.1);
    expect(e.subtotal).toBe(18227.8);
    expect(e.iva).toBe(2916.45);
    expect(e.ivaWithholding).toBe(1944.3);
    expect(e.resico).toBe(227.85);
    expect(e.isr).toBe(0);
    expect(e.taxRegime).toBe('RESICO');
    expect(e.currencyCode).toBe('MXN');
    expect(e.calculatedAt).toBe('2026-12-07T16:00:16.610Z');
  });

  it('el subtotal más IVA menos retenciones da el neto (la pantalla no recalcula, solo lo muestra)', () => {
    const e = currentPeriodEstimate({ data: [row()], summary: summary() });
    expect(Math.round((e.subtotal + e.iva - e.ivaWithholding - e.resico - e.isr) * 100) / 100).toBe(e.net);
  });

  it('sin comisiones en el periodo no hay cálculo (y nada vale más de cero)', () => {
    const e = currentPeriodEstimate({
      data: [],
      summary: summary({ totalNetMxn: '0.00', totalSubtotalMxn: '0.00', transactionCount: 0 }),
    });
    expect(e.exists).toBe(false);
    expect(e.net).toBe(0);
    expect(e.calculatedAt).toBeNull();
  });

  it('sin respuesta todavía (cargando) tampoco hay cálculo', () => {
    expect(currentPeriodEstimate(undefined).exists).toBe(false);
    expect(currentPeriodEstimate(null).exists).toBe(false);
    expect(currentPeriodEstimate({ data: [row()], summary: null }).exists).toBe(false);
  });

  it('una comisión calculada en cero sí cuenta como calculada', () => {
    const e = currentPeriodEstimate({
      data: [row({ totalAmount: '0.00', subtotalEarnings: '0.00' })],
      summary: summary({ totalNetMxn: '0.00', totalSubtotalMxn: '0.00' }),
    });
    expect(e.exists).toBe(true);
    expect(e.net).toBe(0);
  });

  it('con retención por convenio: lo que se deposita es el neto menos la retención', () => {
    const projected = currentPeriodEstimate({
      data: [row()],
      summary: summary({ companyWithholdings: '1500.00', netAfterWithholdings: '17472.10', withholdingsProjected: true }),
    });
    expect(projected.companyWithholdings).toBe(1500);
    expect(projected.withholdingsProjected).toBe(true);
    expect(projected.netToDeposit).toBe(17472.1);

    // Si el API no manda el neto tras retenciones, se resta aquí.
    const noField = currentPeriodEstimate({ data: [row()], summary: summary({ companyWithholdings: '1500.00' }) });
    expect(noField.netToDeposit).toBe(17472.1);
    expect(noField.withholdingsProjected).toBe(false);
  });

  it('sin convenio, lo que se deposita es el neto', () => {
    const e = currentPeriodEstimate({ data: [row()], summary: summary() });
    expect(e.companyWithholdings).toBe(0);
    expect(e.netToDeposit).toBe(e.net);
  });

  it('la fecha del último cálculo es la más reciente de las comisiones del periodo', () => {
    expect(
      lastCalculationAt([
        row({ id: 'a', createdAt: '2026-12-07T12:00:10.000Z' }),
        row({ id: 'b', createdAt: '2026-12-07T16:00:19.000Z' }),
        row({ id: 'c', createdAt: '2026-12-07T16:00:10.000Z' }),
      ]),
    ).toBe('2026-12-07T16:00:19.000Z');
    expect(lastCalculationAt([])).toBeNull();
    expect(lastCalculationAt(null)).toBeNull();
    expect(lastCalculationAt([row({ createdAt: 'no-es-fecha' })])).toBeNull();
  });

  it('régimen y moneda solo se nombran cuando todas las comisiones coinciden', () => {
    const mixed = currentPeriodEstimate({
      data: [row(), row({ id: 'c2', commissionType: 'adjustment', taxRegime: 'ASIMILADOS', currencyCode: 'USD' })],
      summary: summary({ transactionCount: 2 }),
    });
    expect(mixed.taxRegime).toBeNull();
    expect(mixed.currencyCode).toBeNull();

    const usd = currentPeriodEstimate({ data: [row({ currencyCode: 'usd ', taxRegime: undefined })], summary: summary() });
    expect(usd.currencyCode).toBe('USD');
    expect(usd.taxRegime).toBeNull();
  });

  it('montos raros del API no rompen la pantalla', () => {
    expect(toAmount('18972.10')).toBe(18972.1);
    expect(toAmount(12.5)).toBe(12.5);
    expect(toAmount(undefined)).toBe(0);
    expect(toAmount(null)).toBe(0);
    expect(toAmount('')).toBe(0);
    expect(toAmount('abc')).toBe(0);
    expect(toAmount(Number.NaN)).toBe(0);
  });

  it('inicio del portal: qué cifra de comisiones se enseña', () => {
    const base = { isCurrentShown: true, currentTotalNet: 0, previousNet: 11469.66, previousName: 'NOVIEMBRE 2026' };
    // Periodo en curso con comisión calculada → el estimado.
    expect(homeCommissionTile({ ...base, currentTotalNet: 18972.1 })).toBe('estimate');
    // Periodo en curso aún sin comisión → lo cobrado en el último cierre.
    expect(homeCommissionTile(base)).toBe('previous');
    // Sin comisión y sin cierre anterior.
    expect(homeCommissionTile({ ...base, previousNet: null })).toBe('none');
    expect(homeCommissionTile({ ...base, previousName: '' })).toBe('none');
    // Un periodo cerrado siempre enseña lo suyo, valga lo que valga.
    expect(homeCommissionTile({ ...base, isCurrentShown: false })).toBe('past');
    expect(homeCommissionTile({ ...base, isCurrentShown: false, currentTotalNet: 500 })).toBe('past');
    // Un total que no es número no se enseña como estimado.
    expect(homeCommissionTile({ ...base, currentTotalNet: Number.NaN })).toBe('previous');
    expect(homeCommissionTile({ ...base, currentTotalNet: -5 })).toBe('previous');
  });

  it('reconoce los regímenes con etiqueta y deja fuera los desconocidos', () => {
    expect(knownTaxRegime('RESICO')).toBe('RESICO');
    expect(knownTaxRegime(' asimilados ')).toBe('ASIMILADOS');
    expect(knownTaxRegime('SIN_IMPUESTO')).toBe('SIN_IMPUESTO');
    expect(knownTaxRegime('OTRO')).toBeNull();
    expect(knownTaxRegime(null)).toBeNull();
    expect(knownTaxRegime('')).toBeNull();
  });
});
