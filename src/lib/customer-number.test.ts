import { describe, expect, it } from 'vitest';
import { CUSTOMER_NUMBER_MAX_DIGITS, customerNumberDigits } from './customer-number';

// Filtro «No. Distribuidor» de Admin › Usuarios (Sistemas, 22-dic-2026): solo números.

describe('número de distribuidor en un filtro', () => {
  it('deja pasar los dígitos tal cual', () => {
    expect(customerNumberDigits('134712')).toBe('134712');
    expect(customerNumberDigits('')).toBe('');
  });

  it('no acepta letras ni signos: lo tecleado de más se descarta', () => {
    expect(customerNumberDigits('13a47')).toBe('1347');
    expect(customerNumberDigits('abc')).toBe('');
    expect(customerNumberDigits('12-34.5')).toBe('12345');
  });

  it('lo que se pega con espacios o texto alrededor queda limpio', () => {
    expect(customerNumberDigits('  134712 ')).toBe('134712');
    expect(customerNumberDigits('ID 134712')).toBe('134712');
    expect(customerNumberDigits('#134 712')).toBe('134712');
  });

  it('tiene tope de largo y tolera que no venga nada', () => {
    expect(customerNumberDigits('1'.repeat(30))).toHaveLength(CUSTOMER_NUMBER_MAX_DIGITS);
    expect(customerNumberDigits(null)).toBe('');
    expect(customerNumberDigits(undefined)).toBe('');
  });
});
