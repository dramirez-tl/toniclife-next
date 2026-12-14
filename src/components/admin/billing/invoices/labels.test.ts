// Textos del aviso «con qué quedaría la global al reexpedirla» (14-dic-2026).
import { describe, expect, it } from 'vitest';
import { GLOBAL_EXCLUSION_LABELS, reissueDropLabel } from './labels';

describe('reissueDropLabel', () => {
  it('nombra la venta cancelada, el bloqueo y lo que ya no es venta del día', () => {
    expect(reissueDropLabel('sale_cancelled')).toBe('Venta cancelada');
    expect(reissueDropLabel('blocked')).toBe('Tiene un bloqueo por resolver');
    expect(reissueDropLabel('other_payment_form')).toBe('Cambió su forma de pago: va en la global de esa forma');
    expect(reissueDropLabel('not_billable')).toBe('Ya no es una venta facturable del día');
  });

  it('para un motivo de exclusión del día usa el mismo texto que la vista previa', () => {
    expect(reissueDropLabel('nominative_invoiced')).toBe(GLOBAL_EXCLUSION_LABELS.nominative_invoiced);
    expect(reissueDropLabel('already_in_global')).toBe('Ya está en otra global');
  });

  it('un código que la pantalla no conoce se muestra tal cual, sin romper', () => {
    expect(reissueDropLabel('motivo_nuevo')).toBe('motivo_nuevo');
  });
});
