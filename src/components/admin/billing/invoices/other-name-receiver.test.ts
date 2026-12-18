// Factura «a otro nombre» (16-dic-2026): Contabilidad corrige los datos de ESA factura.
import { describe, expect, it } from 'vitest';
import { otherNameFormFrom, otherNameProblem, otherNameReceiver } from './other-name-receiver';

const CAPTURED = {
  rfc: 'CEJ200202XY3',
  legalName: 'COMERCIAL EJEMPLO',
  fiscalRegime: '601',
  postalCode: '76000',
  cfdiUse: 'G01',
  email: null,
};

describe('factura a otro nombre', () => {
  it('se abre con lo que se capturó en la caja y así se puede reintentar', () => {
    const form = otherNameFormFrom(CAPTURED);
    expect(otherNameProblem(form)).toBeNull();
    expect(otherNameReceiver(form)).toEqual({
      rfc: 'CEJ200202XY3',
      legalName: 'COMERCIAL EJEMPLO',
      fiscalRegime: '601',
      postalCode: '76000',
      cfdiUse: 'G01',
    });
  });

  it('limpia lo tecleado antes de mandarlo', () => {
    expect(
      otherNameReceiver({
        ...otherNameFormFrom(CAPTURED),
        rfc: ' cej200202xy3 ',
        legalName: ' comercial ejemplo ',
        email: ' facturas@ejemplo.test ',
      }),
    ).toMatchObject({ rfc: 'CEJ200202XY3', legalName: 'COMERCIAL EJEMPLO', email: 'facturas@ejemplo.test' });
  });

  it.each([
    [{ rfc: 'CEJ20' }, /RFC/],
    [{ legalName: '  ' }, /razón social/],
    [{ fiscalRegime: '' }, /régimen/],
    [{ cfdiUse: '' }, /uso de CFDI/],
    [{ postalCode: '760' }, /código postal/],
    [{ email: 'sin-arroba' }, /correo/],
  ])('no deja timbrar con %o', (patch, message) => {
    expect(otherNameProblem({ ...otherNameFormFrom(CAPTURED), ...patch })).toMatch(message);
  });
});
