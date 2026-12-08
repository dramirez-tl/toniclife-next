// Recibo libre: los textos de «Cálculo del recibo» (cómo salió el ISR y el total). El ISR lo calcula el
// servidor; aquí se prueba que la explicación diga lo mismo que sus sumandos y que el total sea la resta.
import { describe, expect, it } from 'vitest';
import type { FreeReceiptIsrCalculation } from '@/types/distributor-statement';
import {
  capturedIsrComparison,
  isrBracketRangeText,
  isrCalculationLines,
  receiptMath,
  receiptTotalLine,
} from '@/lib/treasury/statement-movements';

const money = (amount: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount);

/** Lo que contesta el servidor para $10,000 (el caso que lo motivó: tres semanas de bono en un depósito). */
const TEN_THOUSAND: FreeReceiptIsrCalculation = {
  subtotal: 10000,
  isr: 729.02,
  total: 9270.98,
  rule: 'bracket',
  bracket: { lowerLimit: 7168.52, upperLimit: 12598.02, fixedQuota: 420.95, marginalRate: 0.1088 },
  excess: 2831.48,
  marginalTax: 308.07,
};

describe('cómo salió el ISR de la tarifa', () => {
  it('dice en qué renglón cae el subtotal y sus sumandos', () => {
    expect(isrCalculationLines(TEN_THOUSAND, money)).toEqual([
      'El subtotal de $10,000.00 cae en el renglón de $7,168.52 a $12,598.02 de la tarifa mensual de asimilados.',
      'ISR = cuota fija $420.95 + 10.88 % del excedente de $2,831.48 ($308.07) = $729.02.',
    ]);
  });

  it('el primer renglón no tiene cuota fija y lo dice', () => {
    const lines = isrCalculationLines(
      {
        subtotal: 500,
        isr: 9.6,
        total: 490.4,
        rule: 'bracket',
        bracket: { lowerLimit: 0.01, upperLimit: 844.59, fixedQuota: 0, marginalRate: 0.0192 },
        excess: 499.99,
        marginalTax: 9.6,
      },
      money,
    );
    expect(lines[1]).toBe('ISR = 1.92 % del excedente de $499.99 = $9.60 (este renglón no tiene cuota fija).');
  });

  it('el último renglón es «en adelante»', () => {
    const top = { lowerLimit: 425642, upperLimit: null, fixedQuota: 133488.54, marginalRate: 0.35 };
    expect(isrBracketRangeText(top, money)).toBe('de $425,642.00 en adelante');
    const [where] = isrCalculationLines(
      { subtotal: 1500000, isr: 509513.84, total: 990486.16, rule: 'bracket', bracket: top, excess: 1074358, marginalTax: 376025.3 },
      money,
    );
    expect(where).toContain('de $425,642.00 en adelante');
  });

  it('avisa cuando se usó el último renglón o el inmediato inferior', () => {
    const base = { ...TEN_THOUSAND };
    expect(isrCalculationLines({ ...base, rule: 'above_top' }, money)[0]).toMatch(/rebasa el último renglón/);
    expect(isrCalculationLines({ ...base, rule: 'floor' }, money)[0]).toMatch(/inmediato inferior/);
  });

  it('sin renglón no hay ISR', () => {
    expect(
      isrCalculationLines({ subtotal: 0.5, isr: 0, total: 0.5, rule: 'below_first', bracket: null, excess: 0, marginalTax: 0 }, money),
    ).toEqual(['Con este subtotal la tarifa mensual de asimilados no causa ISR.']);
  });

  it('sin respuesta del servidor no explica nada', () => {
    expect(isrCalculationLines(null, money)).toEqual([]);
    expect(isrCalculationLines(undefined, money)).toEqual([]);
  });

  it('las tasas se escriben sin decimales de más', () => {
    const line = (marginalRate: number) =>
      isrCalculationLines({ ...TEN_THOUSAND, bracket: { ...TEN_THOUSAND.bracket!, marginalRate } }, money)[1];
    expect(line(0.064)).toContain('6.4 % del excedente');
    expect(line(0.3)).toContain('30 % del excedente');
    expect(line(0.2136)).toContain('21.36 % del excedente');
  });
});

describe('los tres números del recibo mientras se captura', () => {
  it('con el ISR que calcula el sistema: total = subtotal − ISR', () => {
    const math = receiptMath({ subtotal: 10000, isrMode: 'calculated', capturedIsr: null, calculation: TEN_THOUSAND });
    expect(math).toEqual({ subtotal: 10000, isr: 729.02, total: 9270.98, isrSource: 'calculated', calculatedIsr: 729.02, difference: null });
    expect(receiptTotalLine(math!, money)).toBe('Total = subtotal $10,000.00 − ISR $729.02 = $9,270.98.');
  });

  it('sin subtotal no hay nada que mostrar', () => {
    expect(receiptMath({ subtotal: null, isrMode: 'calculated', capturedIsr: null, calculation: TEN_THOUSAND })).toBeNull();
    expect(receiptMath({ subtotal: 0, isrMode: 'calculated', capturedIsr: null, calculation: null })).toBeNull();
  });

  it('mientras el servidor no contesta, el ISR calculado todavía no se muestra', () => {
    expect(receiptMath({ subtotal: 10000, isrMode: 'calculated', capturedIsr: null, calculation: undefined })).toBeNull();
  });

  it('no usa el ISR de OTRO subtotal (el que se estaba tecleando antes)', () => {
    expect(receiptMath({ subtotal: 12000, isrMode: 'calculated', capturedIsr: null, calculation: TEN_THOUSAND })).toBeNull();
  });

  it('con el ISR capturado: usa el capturado y dice cuánto difiere del de la tarifa', () => {
    const math = receiptMath({ subtotal: 10000, isrMode: 'captured', capturedIsr: 526.51, calculation: TEN_THOUSAND });
    expect(math).toEqual({ subtotal: 10000, isr: 526.51, total: 9473.49, isrSource: 'captured', calculatedIsr: 729.02, difference: -202.51 });
    expect(capturedIsrComparison(math!, money)).toBe('El sistema calcularía $729.02: capturaste $202.51 menos.');
  });

  it('capturado de más', () => {
    const math = receiptMath({ subtotal: 10000, isrMode: 'captured', capturedIsr: 800, calculation: TEN_THOUSAND });
    expect(capturedIsrComparison(math!, money)).toBe('El sistema calcularía $729.02: capturaste $70.98 más.');
  });

  it('capturado igual al de la tarifa', () => {
    const math = receiptMath({ subtotal: 10000, isrMode: 'captured', capturedIsr: 729.02, calculation: TEN_THOUSAND });
    expect(capturedIsrComparison(math!, money)).toBe('Es igual al que calcula el sistema ($729.02).');
  });

  it('capturado en cero es válido (se retuvo nada)', () => {
    const math = receiptMath({ subtotal: 10000, isrMode: 'captured', capturedIsr: 0, calculation: TEN_THOUSAND });
    expect(math?.isr).toBe(0);
    expect(math?.total).toBe(10000);
  });

  it('capturado sin escribir todavía: no hay total', () => {
    expect(receiptMath({ subtotal: 10000, isrMode: 'captured', capturedIsr: null, calculation: TEN_THOUSAND })).toBeNull();
  });

  it('capturado sin respuesta del servidor: hay total pero no comparación', () => {
    const math = receiptMath({ subtotal: 10000, isrMode: 'captured', capturedIsr: 500, calculation: null });
    expect(math).toMatchObject({ isr: 500, total: 9500, calculatedIsr: null, difference: null });
    expect(capturedIsrComparison(math!, money)).toBeNull();
  });

  it('con el ISR del sistema no hay comparación que mostrar', () => {
    const math = receiptMath({ subtotal: 10000, isrMode: 'calculated', capturedIsr: null, calculation: TEN_THOUSAND });
    expect(capturedIsrComparison(math!, money)).toBeNull();
  });
});
