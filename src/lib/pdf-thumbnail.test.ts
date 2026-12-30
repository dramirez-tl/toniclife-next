import { describe, expect, it } from 'vitest';
import {
  PDF_THUMB_MAX_BYTES,
  PDF_THUMB_MAX_RATIO,
  PDF_THUMB_SIDE,
  canThumbPdf,
  pdfThumbBox,
} from './pdf-thumbnail';

describe('canThumbPdf', () => {
  it('acepta un PDF de peso normal', () => {
    expect(canThumbPdf(24_000)).toBe(true);
    expect(canThumbPdf(PDF_THUMB_MAX_BYTES)).toBe(true);
  });

  it('deja con su ficha a los muy pesados y a los que no traen peso', () => {
    expect(canThumbPdf(PDF_THUMB_MAX_BYTES + 1)).toBe(false);
    expect(canThumbPdf(0)).toBe(false);
    expect(canThumbPdf(-5)).toBe(false);
    expect(canThumbPdf(null)).toBe(false);
    expect(canThumbPdf(undefined)).toBe(false);
    expect(canThumbPdf(Number.NaN)).toBe(false);
  });
});

describe('pdfThumbBox', () => {
  it('hoja carta vertical: el ancho (lado corto) mide el lado de la miniatura', () => {
    const box = pdfThumbBox({ width: 612, height: 792 });
    expect(box).not.toBeNull();
    expect(box?.width).toBe(PDF_THUMB_SIDE);
    expect(box?.height).toBe(Math.round((792 * PDF_THUMB_SIDE) / 612));
    expect(box?.scale).toBeCloseTo(PDF_THUMB_SIDE / 612, 10);
  });

  it('hoja horizontal: el alto (lado corto) mide el lado de la miniatura', () => {
    const box = pdfThumbBox({ width: 792, height: 612 });
    expect(box?.height).toBe(PDF_THUMB_SIDE);
    expect(box?.width).toBe(Math.round((792 * PDF_THUMB_SIDE) / 612));
  });

  it('una tira muy larga se recorta: el lienzo no pasa del tope', () => {
    const box = pdfThumbBox({ width: 226, height: 4000 });
    expect(box?.width).toBe(PDF_THUMB_SIDE);
    expect(box?.height).toBe(PDF_THUMB_SIDE * PDF_THUMB_MAX_RATIO);
    // La escala no cambia: se dibuja el arranque de la hoja a tamaño legible.
    expect(box?.scale).toBeCloseTo(PDF_THUMB_SIDE / 226, 10);
  });

  it('una hoja muy ancha también se recorta', () => {
    const box = pdfThumbBox({ width: 5000, height: 200 });
    expect(box?.height).toBe(PDF_THUMB_SIDE);
    expect(box?.width).toBe(PDF_THUMB_SIDE * PDF_THUMB_MAX_RATIO);
  });

  it('respeta otro lado y otro tope', () => {
    const box = pdfThumbBox({ width: 100, height: 1000 }, 50, 2);
    expect(box).toEqual({ scale: 0.5, width: 50, height: 100 });
  });

  it('hoja cuadrada', () => {
    expect(pdfThumbBox({ width: 300, height: 300 }, 96)).toEqual({ scale: 0.32, width: 96, height: 96 });
  });

  it('sin tamaño válido no hay lienzo', () => {
    expect(pdfThumbBox({ width: 0, height: 792 })).toBeNull();
    expect(pdfThumbBox({ width: 612, height: -1 })).toBeNull();
    expect(pdfThumbBox({ width: Number.NaN, height: 792 })).toBeNull();
    expect(pdfThumbBox({ width: Number.POSITIVE_INFINITY, height: 792 })).toBeNull();
    expect(pdfThumbBox({ width: 612, height: 792 }, 0)).toBeNull();
    expect(pdfThumbBox({ width: 612, height: 792 }, 192, 0.5)).toBeNull();
  });
});
