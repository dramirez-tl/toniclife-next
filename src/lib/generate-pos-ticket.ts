// generate-pos-ticket.ts — PDF ticket generator for POS sales
// Based on generate-order-ticket.ts, adapted for Sale type

import type { jsPDF } from 'jspdf';
import type { Sale } from '@/types/pos';
import { applyPdfFontScale, resolvePdfFontScale } from './pdf-font-scale';
import { buildPosTicketTotals, ticketLineAmount } from './pos-ticket-totals';
import { saleLinePromo, saleLinePromoText } from './pos/sale-line-promo';

// ================================
// Types
// ================================

export interface PosTicketBranchConfig {
  ticketName?: string;
  ticketAddress?: string;
  ticketHeader?: string;
  ticketFooter?: string;
  addressPhone?: string;
}

interface PosTicketOptions {
  branch?: PosTicketBranchConfig;
  currencyLabel?: string; // e.g. "Pesos Mexicanos"
  /** Tamaño de letra (Preferencias del admin): 1 = normal. Sin valor, la preferencia del usuario. */
  fontScale?: number;
}

// ================================
// Constants
// ================================

const PAGE_W = 72; // mm — printable width of POS-80 (80mm paper minus physical margins)
const PAGE_H = 200; // mm
const MARGIN = 3;
const CONTENT_W = PAGE_W - MARGIN * 2;
const TOP_MARGIN = 6;
const BOTTOM_MARGIN = 6;
const FONT_BODY = 'helvetica';
const FONT_MONO = 'courier';

const COMPANY = {
  name: 'TONIC WORLD CENTER S.A. DE C.V.',
  rfc: 'TWC-140715-8R6',
  address: [
    'BOSQUES DE DURAZNOS No. 65',
    'BOSQUES DE LAS LOMAS, CP 11700',
    'MIGUEL HIDALGO, CDMX.',
  ],
};

// ================================
// Helpers
// ================================

function checkPage(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > PAGE_H - BOTTOM_MARGIN) {
    doc.addPage([PAGE_W, PAGE_H]);
    return TOP_MARGIN;
  }
  return y;
}

function centerText(doc: jsPDF, text: string, y: number, fontSize?: number): number {
  if (fontSize) doc.setFontSize(fontSize);
  const lines = doc.splitTextToSize(text, CONTENT_W) as string[];
  const lh = doc.getLineHeight() / doc.internal.scaleFactor;
  lines.forEach((line: string) => {
    y = checkPage(doc, y, lh);
    const w = doc.getTextWidth(line);
    doc.text(line, (PAGE_W - w) / 2, y);
    y += lh;
  });
  return y;
}

function leftText(doc: jsPDF, text: string, y: number, fontSize?: number): number {
  if (fontSize) doc.setFontSize(fontSize);
  const lines = doc.splitTextToSize(text, CONTENT_W) as string[];
  const lh = doc.getLineHeight() / doc.internal.scaleFactor;
  lines.forEach((line: string) => {
    y = checkPage(doc, y, lh);
    doc.text(line, MARGIN, y);
    y += lh;
  });
  return y;
}

function drawSeparator(doc: jsPDF, y: number): number {
  y += 1.5;
  y = checkPage(doc, y, 5);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  return y + 3.5;
}

function fmtCurrency(amount: number | string): string {
  const n = typeof amount === 'string' ? parseFloat(amount) : amount;
  return n.toFixed(2);
}

function fmtDate(dateStr: string | Date): string {
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function fmtTime(dateStr: string | Date): string {
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ampm = d.getHours() >= 12 ? 'PM' : 'AM';
  return `${hh}:${min}:${ss} ${ampm}`;
}

function paymentMethodLabel(method: string): string {
  switch (method) {
    case 'cash': return 'Efectivo';
    case 'card': return 'Tarjeta';
    case 'transfer': return 'Transferencia';
    case 'mixed': return 'Mixto';
    default: return method;
  }
}

// ================================
// Main generator
// ================================

/**
 * Generates a POS sale ticket PDF and returns the blob URL for preview.
 */
export async function generatePosTicketPdf(
  sale: Sale,
  options?: PosTicketOptions,
): Promise<string> {
  const { jsPDF: JsPDF } = await import('jspdf');

  let LOGO_BASE64: string | null = null;
  try {
    const logoModule = await import('./logo-base64');
    LOGO_BASE64 = logoModule.LOGO_BASE64;
  } catch {
    // logo not available
  }

  const branch = options?.branch;
  const currencyLabel = options?.currencyLabel || 'Pesos Mexicanos';

  // Generate barcode once (reused in both passes)
  let barcodeDataUrl: string | null = null;
  try {
    barcodeDataUrl = await generateBarcodeDataUrl(sale.saleNumber);
  } catch {
    // barcode generation failed
  }

  // First pass: measure content height with a throwaway doc
  // Letra más grande para quien lo configuró en Preferencias (misma escala en
  // la pasada de medición y en la final, para que la altura coincida).
  const fontScale = resolvePdfFontScale(options?.fontScale);
  const measureDoc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: [PAGE_W, PAGE_H] });
  applyPdfFontScale(measureDoc, fontScale);
  const measuredHeight = renderTicketContent(measureDoc, sale, LOGO_BASE64, branch, currencyLabel, barcodeDataUrl);
  const finalPageH = measuredHeight + BOTTOM_MARGIN;

  // Second pass: create final doc with exact height
  const doc = new JsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAGE_W, finalPageH],
  });
  applyPdfFontScale(doc, fontScale);

  renderTicketContent(doc, sale, LOGO_BASE64, branch, currencyLabel, barcodeDataUrl);

  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

/**
 * Renders all ticket content onto a jsPDF doc. Returns final Y position.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderTicketContent(doc: any, sale: Sale, LOGO_BASE64: string | null, branch: any, currencyLabel: string, barcodeDataUrl: string | null): number {
  let y = TOP_MARGIN;

  // ----- 1. Logo -----
  if (LOGO_BASE64) {
    try {
      const logoW = 38;
      const logoH = 8;
      const logoX = (PAGE_W - logoW) / 2;
      doc.addImage(LOGO_BASE64, 'PNG', logoX, y, logoW, logoH);
      y += logoH + 1;
    } catch {
      y += 2;
    }
  } else {
    y += 2;
  }

  // ----- 2. Empresa -----
  y = drawSeparator(doc, y);
  y += 1;
  doc.setFont(FONT_BODY, 'bold');
  doc.setFontSize(8.5);
  y = centerText(doc, COMPANY.name, y);
  y += 0.5;
  doc.setFont(FONT_BODY, 'normal');
  doc.setFontSize(7.5);
  y = centerText(doc, COMPANY.rfc, y);
  for (const line of COMPANY.address) {
    y = centerText(doc, line, y);
  }
  y += 1;

  // ----- 3. Sucursal -----
  y = drawSeparator(doc, y);
  doc.setFont(FONT_BODY, 'bold');
  doc.setFontSize(7.5);

  if (branch?.ticketName) {
    y = centerText(doc, branch.ticketName, y);
  } else if (sale.branchName) {
    y = centerText(doc, sale.branchName, y);
  }
  if (branch?.ticketAddress) {
    doc.setFont(FONT_BODY, 'normal');
    const addrLines = branch.ticketAddress.split('\n');
    for (const line of addrLines) {
      y = centerText(doc, line.trim(), y);
    }
  }
  if (branch?.addressPhone) {
    doc.setFont(FONT_BODY, 'normal');
    y = centerText(doc, `TELS. ${branch.addressPhone}`, y);
  }

  // ----- 4. Info Venta -----
  y = drawSeparator(doc, y);
  doc.setFontSize(7.5);

  const custName = sale.customerName?.trim() || 'Público en General';
  doc.setFont(FONT_BODY, 'bold');
  const customerLabel = sale.customerNumber
    ? `Cliente: ${custName} (#${sale.customerNumber})`
    : `Cliente: ${custName}`;
  y = leftText(doc, customerLabel, y);
  y += 1;
  doc.setFont(FONT_BODY, 'bold');
  y = leftText(doc, 'Venta:', y);
  doc.setFont(FONT_BODY, 'normal');
  doc.setFontSize(7);
  y = leftText(doc, sale.saleNumber, y);
  doc.setFontSize(7.5);
  doc.setFont(FONT_BODY, 'normal');
  y = leftText(doc, `Vendedor: ${sale.sellerName}`, y);

  const saleDate = sale.createdAt;
  y = leftText(doc, `Fecha: ${fmtDate(saleDate)}    Hora: ${fmtTime(saleDate)}`, y);

  // ----- 5. Tabla Productos -----
  y = drawSeparator(doc, y);

  const colClave = MARGIN;
  const colCant = MARGIN + 16;
  const colPrecio = MARGIN + 26;
  const colTotal = PAGE_W - MARGIN;

  doc.setFont(FONT_MONO, 'bold');
  doc.setFontSize(7.5);
  y = checkPage(doc, y, 4);
  doc.text('CLAVE', colClave, y);
  doc.text('CANT', colCant, y);
  doc.text('PRECIO', colPrecio, y);
  const hdrTotalW = doc.getTextWidth('TOTAL');
  doc.text('TOTAL', colTotal - hdrTotalW, y);
  y += doc.getLineHeight() / doc.internal.scaleFactor;

  y = leftText(doc, '--------  --------  --------  --------', y);

  doc.setFont(FONT_MONO, 'normal');
  doc.setFontSize(7.5);
  for (const item of sale.items) {
    const lh = doc.getLineHeight() / doc.internal.scaleFactor;
    y = checkPage(doc, y, lh * 2);

    const code = item.productSku || item.productId.slice(0, 8);
    const qty = String(item.quantity);
    const price = fmtCurrency(item.unitPrice);
    // Con descuento global el renglón va en bruto (pos-ticket-totals.ts).
    const total = fmtCurrency(ticketLineAmount(sale, item));

    doc.text(code, colClave, y);
    doc.text(qty, colCant, y);
    doc.text(price, colPrecio, y);
    const totalW = doc.getTextWidth(total);
    doc.text(total, colTotal - totalW, y);
    y += lh;

    if (item.productName) {
      const nameLines = doc.splitTextToSize(item.productName, CONTENT_W) as string[];
      for (const nl of nameLines) {
        y = checkPage(doc, y, lh);
        doc.text(nl, colClave, y);
        y += lh;
      }
    }

    // Promoción o descuento del renglón, como en el ticket de la caja.
    const promo = saleLinePromo(sale, item);
    if (promo) {
      const promoText = saleLinePromoText(promo, (n) => `$${fmtCurrency(n)}`);
      const promoLines = doc.splitTextToSize(`  ${promoText}`, CONTENT_W) as string[];
      for (const pl of promoLines) {
        y = checkPage(doc, y, lh);
        doc.text(pl, colClave, y);
        y += lh;
      }
    }
  }

  // ----- 6. Totales -----
  y = drawSeparator(doc, y);
  doc.setFont(FONT_MONO, 'normal');
  doc.setFontSize(7.5);

  // Filas del bloque (pos-ticket-totals.ts). Sin descuento global son las de
  // siempre (SUB Total base, IVA/TAX, TOTAL). Con cupón o descuento global,
  // la presentación del 29-oct-2026: el API manda subtotal/taxAmount YA netos
  // del descuento prorrateado y discountAmount = D con impuesto, así que se
  // imprime SUB Total bruto (total + D), Cupón −D, TOTAL y debajo "IVA
  // incluido"; en US (impuesto añadido) Subtotal sin impuesto, Descuento en el
  // espacio del precio, Tax y TOTAL.
  const totals = buildPosTicketTotals(sale);
  const drawTotalsRow = (label: string, val: string) => {
    const lh = doc.getLineHeight() / doc.internal.scaleFactor;
    y = checkPage(doc, y, lh);
    const labelW = doc.getTextWidth(label + '  ');
    const valW = doc.getTextWidth(val);
    doc.text(label, colTotal - labelW - valW, y);
    doc.text(val, colTotal - valW, y);
    y += lh;
  };
  for (const [label, val] of totals.rows) drawTotalsRow(label, val);

  doc.setFont(FONT_MONO, 'bold');
  doc.setFontSize(8.5);
  y = checkPage(doc, y, 4);
  const [totalLabel, totalVal] = totals.total;
  const tLabelW = doc.getTextWidth(totalLabel + '  ');
  const tValW = doc.getTextWidth(totalVal);
  doc.text(totalLabel, colTotal - tLabelW - tValW, y);
  doc.text(totalVal, colTotal - tValW, y);
  y += doc.getLineHeight() / doc.internal.scaleFactor;

  doc.setFont(FONT_MONO, 'normal');
  doc.setFontSize(7.5);
  // "IVA incluido" informativo: solo con descuento global y precio con impuesto incluido.
  for (const [label, val] of totals.after) drawTotalsRow(label, val);
  const currLabel = 'MONEDA';
  const cLabelW = doc.getTextWidth(currLabel + '  ');
  const cValW = doc.getTextWidth(currencyLabel);
  doc.text(currLabel, colTotal - cLabelW - cValW, y);
  doc.text(currencyLabel, colTotal - cValW, y);
  y += doc.getLineHeight() / doc.internal.scaleFactor;

  // ----- 7. Datos Pago -----
  y = drawSeparator(doc, y);
  doc.setFont(FONT_BODY, 'bold');
  doc.setFontSize(8);
  y = leftText(doc, 'Datos del Pago', y);
  doc.setFont(FONT_BODY, 'normal');
  doc.setFontSize(7.5);

  for (const payment of sale.payments) {
    const methodName = paymentMethodLabel(payment.paymentMethod);
    y = leftText(doc, `${methodName}: $${fmtCurrency(payment.amount)}`, y);
    if (payment.amountReceived && payment.changeGiven && payment.changeGiven > 0) {
      y = leftText(doc, `  Recibido: $${fmtCurrency(payment.amountReceived)}  Cambio: $${fmtCurrency(payment.changeGiven)}`, y);
    }
    if (payment.cardLast4) {
      y = leftText(doc, `  Tarjeta: ****${payment.cardLast4}`, y);
    }
    if (payment.referenceNumber) {
      y = leftText(doc, `  Ref: ${payment.referenceNumber}`, y);
    }
  }

  y = leftText(doc, `Fecha de Pago: ${fmtDate(saleDate)}`, y);

  // ----- 8. Puntos y Volumen de Negocio -----
  const totalPoints = sale.items.reduce((sum, item) => sum + (item.points || 0) * item.quantity, 0);
  const totalBV = sale.items.reduce((sum, item) => sum + (item.businessValue || 0) * item.quantity, 0);

  if (totalPoints > 0 || totalBV > 0) {
    y = drawSeparator(doc, y);
    doc.setFont(FONT_BODY, 'bold');
    doc.setFontSize(8);
    y = leftText(doc, 'Puntos y Volumen de Negocio', y);
    doc.setFont(FONT_BODY, 'normal');
    doc.setFontSize(7.5);
    if (totalPoints > 0) {
      y = leftText(doc, `Puntos: ${totalPoints.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, y);
    }
    if (totalBV > 0) {
      y = leftText(doc, `Vol. Negocio: ${totalBV.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, y);
    }
    if (sale.accumulatedPoints != null && sale.accumulatedPoints > 0) {
      const fmt = (n: number) => n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      y = leftText(doc, `Puntos acumulados del periodo: ${fmt(sale.accumulatedPoints)}`, y);
    }
  }

  // ----- 9. Footer -----
  y += 2;
  doc.setFont(FONT_BODY, 'normal');
  doc.setFontSize(6.5);
  y = centerText(
    doc,
    'TE INVITAMOS A SER PREMIUM Y PARA PERFECCIONAR TU DESARROLLO INSCRIBETE AL SISTEMA EDUCATIVO UNIVERSIDAD TONIC LIFE',
    y,
  );

  y = drawSeparator(doc, y);
  doc.setFont(FONT_BODY, 'bold');
  doc.setFontSize(7);
  y = centerText(doc, 'PAGO HECHO EN UNA SOLA EXHIBICION', y);
  y = centerText(doc, 'ESTE COMPROBANTE NO ES VALIDO', y);
  y = centerText(doc, 'PARA EFECTOS FISCALES', y);

  y = drawSeparator(doc, y);
  doc.setFont(FONT_BODY, 'normal');
  doc.setFontSize(7);
  y = centerText(doc, 'https://toniclife.com/', y);
  y = centerText(doc, 'Tel. Callcenter', y);
  doc.setFont(FONT_BODY, 'bold');
  y = centerText(doc, '800 832 1852', y);
  y = centerText(doc, '462 626 4304', y);

  y += 3;
  doc.setFont(FONT_BODY, 'bolditalic');
  doc.setFontSize(7.5);
  y = centerText(doc, '"EN TONIC LIFE... CONFIAMOS EN DIOS"', y);

  if (branch?.ticketFooter) {
    y += 2;
    doc.setFont(FONT_BODY, 'normal');
    doc.setFontSize(6.5);
    y = centerText(doc, branch.ticketFooter, y);
  }

  // ----- 10. Barcode -----
  if (barcodeDataUrl) {
    try {
      y += 2;
      y = drawSeparator(doc, y);
      const barcodeW = CONTENT_W - 4;
      const barcodeH = 12;
      const barcodeX = (PAGE_W - barcodeW) / 2;
      doc.addImage(barcodeDataUrl, 'PNG', barcodeX, y, barcodeW, barcodeH);
      y += barcodeH + 2.5;
      doc.setFont(FONT_MONO, 'normal');
      doc.setFontSize(5);
      const numW = doc.getTextWidth(sale.saleNumber);
      doc.text(sale.saleNumber, (PAGE_W - numW) / 2, y);
      y += doc.getLineHeight() / doc.internal.scaleFactor;
    } catch {
      // barcode render failed — skip silently
    }
  }

  return y;
}

/**
 * Generates a Code 128 barcode as a data URL using an offscreen canvas.
 */
async function generateBarcodeDataUrl(text: string): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const JsBarcode = (await import('jsbarcode')).default;
    const canvas = document.createElement('canvas');
    JsBarcode(canvas, text, {
      format: 'CODE128',
      width: 1,
      height: 40,
      displayValue: false,
      margin: 0,
    });
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
