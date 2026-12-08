import { describe, expect, it } from 'vitest';
import { countryLabel, countryText } from './useDistributorCountry';

const COUNTRIES = [
  { id: 'mx', name: 'México', currencyCode: 'MXN' },
  { id: 'us', name: 'Estados Unidos', currencyCode: 'USD' },
  { id: 'xx', name: 'País sin moneda' },
];

describe('país del distribuidor en su ficha', () => {
  it('nombre del país con su moneda', () => {
    expect(countryLabel(COUNTRIES[0])).toBe('México · MXN');
    expect(countryLabel(COUNTRIES[2])).toBe('País sin moneda');
    expect(countryText('us', COUNTRIES, false)).toBe('Estados Unidos · USD');
  });

  it('sin país en la cuenta lo dice, cargue o no el catálogo', () => {
    expect(countryText(null, COUNTRIES, false)).toBe('Sin país asignado');
    expect(countryText(undefined, undefined, true)).toBe('Sin país asignado');
  });

  it('mientras carga el catálogo no afirma nada; si el país no está en el catálogo, lo avisa', () => {
    expect(countryText('mx', undefined, true)).toBe('…');
    expect(countryText('zz', COUNTRIES, false)).toBe('No disponible');
    expect(countryText('mx', undefined, false)).toBe('No disponible');
  });
});
