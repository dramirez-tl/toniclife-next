// qr-encode.test.ts — El QR se calcula en la página (sin servicios externos): la matriz debe
// ser, módulo por módulo, la que marca la norma. Los vectores de abajo se calcularon con una
// biblioteca de referencia (misma versión, nivel M y máscara) y además se leyeron con un lector.

import { describe, expect, it } from 'vitest';
import {
  encodeQr,
  qrByteCapacity,
  qrSvgPath,
  qrVersionFor,
  QR_MAX_VERSION,
  QR_QUIET_ZONE,
  type QrMatrix,
} from './qr-encode';

const asRows = (matrix: QrMatrix): string[] =>
  matrix.map((row) => row.map((dark) => (dark ? '1' : '0')).join(''));

// Liga de la evaluación (44 bytes) → versión 4, máscara 2.
const LINK = 'https://www.toniclife.com/es-mx/salud/123456';
const LINK_ROWS = [
  '111111100000010011110001001111111',
  '100000100111011111001010101000001',
  '101110101000010111101000001011101',
  '101110101110101010001110101011101',
  '101110101000010101100000101011101',
  '100000101011101111001010101000001',
  '111111101010101010101010101111111',
  '000000001000001100100111000000000',
  '101111100111111101000010001111100',
  '000011010001101000111101001101101',
  '000100100110100110100100100010110',
  '011100001011001000011111010011111',
  '110100100111000100100101000011000',
  '110101010110101110001011111100111',
  '100010100011011001110010011011110',
  '100001011000001010011100011011100',
  '001100100010011011010010110110001',
  '000001000011000011111001111101111',
  '101011110110000111001010000110110',
  '101011010111110111100001001111111',
  '101100101110001110011110000111011',
  '100011001011001101100001111101001',
  '100110111001101111001100110100110',
  '101101000101100100000110011001100',
  '101000100101100101000010111111011',
  '000000001001101010111101100010101',
  '111111100100110110100101101010100',
  '100000101110100010001111100011100',
  '101110101010100000110100111111001',
  '101110101100100111001111010011101',
  '101110101100001000010001111101100',
  '100000100011000010011111000011100',
  '111111101110010001110010111100010',
];

// Un solo carácter → versión 1, máscara 0.
const ONE_ROWS = [
  '111111100111001111111',
  '100000101011101000001',
  '101110100010001011101',
  '101110100100001011101',
  '101110101100101011101',
  '100000100010101000001',
  '111111101010101111111',
  '000000000001100000000',
  '101010100011000010010',
  '100111000100001000110',
  '010000101110100010001',
  '101010000110001000100',
  '101001101010101010101',
  '000000001111010101010',
  '111111100001011101111',
  '100000100101110111000',
  '101110101101011101101',
  '101110100000001000110',
  '101110101100100010001',
  '100000100110001000110',
  '111111101000101010111',
];

// 122 bytes → versión 7 (lleva bloque de versión y 6 patrones de alineación), máscara 5.
const LONG = 'z'.repeat(122);
const LONG_ROWS = [
  '111111100000001110001100001100110000101111111',
  '100000101000111010001011111011001001001000001',
  '101110101100111010001000001010011101001011101',
  '101110101100000101110100000110011101101011101',
  '101110100010000111011111110111101011101011101',
  '100000100001001010001000111011001100001000001',
  '111111101010101010101010101010101010101111111',
  '000000001010001010001000101110011010000000000',
  '100000101101001011111111101000010111011001110',
  '111000001111111001000001011001100111111000010',
  '000011100001001110011111111111001010011110010',
  '111011011010101010010100001110011010001111101',
  '110110101100110100110001010011001100010010010',
  '110101000101010111001011010011101101110010011',
  '000011100011110000011111111111001010011110010',
  '001110010111000110011110000100010000000101100',
  '000101100011110111101010001000010111001001001',
  '011001011011010111001011010011101101110010011',
  '001011111000111011000100100100010001000101001',
  '101001011101000010010100001110011010001111101',
  '100111111011101101101111101000010111111111001',
  '011010001001110101011000111001100111100010010',
  '111010101101011010001010111111001011101010010',
  '110110001110100010011000101110011010100011101',
  '101111111000111111101111110011001101111110010',
  '110011011000000110111110010011101101101100011',
  '111011110111011010000111011111001011010110010',
  '111111010010001000111001100100010001010001100',
  '111001111100000100111000001000010110101011001',
  '111111001011100111011110010011101101101100011',
  '010000100011010111011100000100010000001101001',
  '010001001110001011110011101110011011011011101',
  '100010111000001101011000001000010110101011001',
  '010100000011100010110100011001100111100110010',
  '000010111000010000000111011111001011010110010',
  '011110001110011101110011101110011011011011101',
  '100110101010010000001111110011001101111110010',
  '000000001000000010111000110011101100100010011',
  '111111100010010100111010111111001011101010010',
  '100000100110000000011000100100010000100011100',
  '101110100001101010001111101000010111111111001',
  '101110100111101011001100010011101101001110011',
  '101110100001101110010001000100010000110011001',
  '100000100010101011011011001110011010010011100',
  '111111101110001001110111101000010110011111010',
];

describe('encodeQr', () => {
  it('la liga de la evaluación sale igual que la referencia', () => {
    const qr = encodeQr(LINK, { mask: 2 });
    expect(qr.version).toBe(4);
    expect(qr.size).toBe(33);
    expect(asRows(qr.matrix)).toEqual(LINK_ROWS);
  });

  it('versión 1 (un carácter) igual que la referencia', () => {
    const qr = encodeQr('A', { mask: 0 });
    expect(qr.version).toBe(1);
    expect(asRows(qr.matrix)).toEqual(ONE_ROWS);
  });

  it('versión 7 (bloque de versión, varios bloques de corrección) igual que la referencia', () => {
    const qr = encodeQr(LONG, { mask: 5 });
    expect(qr.version).toBe(7);
    expect(asRows(qr.matrix)).toEqual(LONG_ROWS);
  });

  it('sin máscara forzada elige una válida y la matriz es cuadrada', () => {
    const qr = encodeQr(LINK);
    expect(qr.mask).toBeGreaterThanOrEqual(0);
    expect(qr.mask).toBeLessThanOrEqual(7);
    expect(qr.matrix).toHaveLength(qr.size);
    for (const row of qr.matrix) expect(row).toHaveLength(qr.size);
    // La elegida es la de la referencia para esta liga.
    expect(qr.mask).toBe(2);
    expect(asRows(qr.matrix)).toEqual(LINK_ROWS);
  });

  it('una máscara fuera de rango se ignora (se elige sola)', () => {
    expect(encodeQr(LINK, { mask: 9 }).mask).toBe(2);
    expect(encodeQr(LINK, { mask: 1.5 }).mask).toBe(2);
  });

  it('los tres localizadores siempre están en sus esquinas', () => {
    for (const text of ['A', LINK, LONG]) {
      const { matrix, size } = encodeQr(text);
      for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
        expect(matrix[cy][cx]).toBe(true); // centro oscuro
        expect(matrix[cy - 2][cx]).toBe(false); // anillo claro
        expect(matrix[cy - 3][cx]).toBe(true); // marco oscuro
      }
    }
  });

  it('acentos y eñes cuentan como bytes UTF-8', () => {
    // 'ñ' son 2 bytes: 7 eñes = 14 bytes caben en la versión 1; 8 ya no.
    expect(encodeQr('ñ'.repeat(7)).version).toBe(1);
    expect(encodeQr('ñ'.repeat(8)).version).toBe(2);
  });

  it('un texto que no cabe en la versión 10 se rechaza', () => {
    expect(() => encodeQr('u'.repeat(213))).not.toThrow();
    expect(() => encodeQr('u'.repeat(214))).toThrow(RangeError);
  });

  it('minVersion sube la versión, nunca la baja', () => {
    expect(encodeQr('A', { minVersion: 3 }).version).toBe(3);
    expect(encodeQr(LINK, { minVersion: 1 }).version).toBe(4);
    expect(encodeQr('A', { minVersion: 99 }).version).toBe(QR_MAX_VERSION);
  });
});

describe('capacidad', () => {
  it('bytes por versión (nivel M) según la norma', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(qrByteCapacity)).toEqual([
      14, 26, 42, 62, 84, 106, 122, 152, 180, 213,
    ]);
  });

  it('qrVersionFor da la versión más chica donde cabe', () => {
    expect(qrVersionFor(0)).toBe(1);
    expect(qrVersionFor(14)).toBe(1);
    expect(qrVersionFor(15)).toBe(2);
    expect(qrVersionFor(62)).toBe(4);
    expect(qrVersionFor(63)).toBe(5);
    expect(qrVersionFor(213)).toBe(10);
    expect(qrVersionFor(214)).toBeNull();
  });
});

describe('qrSvgPath', () => {
  it('un rectángulo por tramo oscuro, corrido por el margen', () => {
    const matrix: QrMatrix = [
      [true, true, false],
      [false, false, true],
    ];
    expect(qrSvgPath(matrix, 1)).toBe('M1 1h2v1h-2zM3 2h1v1h-1z');
    expect(qrSvgPath(matrix)).toBe(
      `M${QR_QUIET_ZONE} ${QR_QUIET_ZONE}h2v1h-2zM${QR_QUIET_ZONE + 2} ${QR_QUIET_ZONE + 1}h1v1h-1z`,
    );
  });

  it('matriz sin módulos oscuros → trazo vacío', () => {
    expect(qrSvgPath([[false, false]])).toBe('');
  });
});
