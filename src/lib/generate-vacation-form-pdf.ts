// generate-vacation-form-pdf.ts - «Solicitud y constancia de vacaciones» en PDF.
//
// Reproduce el formato de papel que RRHH entrega para firma del trabajador y de
// su jefe de área (pedido de Sistemas, 9-dic-2026): mismas casillas, mismos
// textos y mismas fechas («14-ene-19», «14/12/2026», «05 DIAS»). Las firmas se
// siguen poniendo a mano sobre la hoja impresa.
//
// Hoja carta vertical; el formato ocupa la mitad de arriba (la mitad de abajo
// puede llevar una segunda copia para el expediente). Misma receta que el
// gafete: import dinámico de jspdf y medidas en milímetros.

import { saveBlob } from '@/lib/download';
import {
  formDays,
  formReturnNote,
  formShortDate,
  formSlashDate,
  formUpper,
  type VacationFormData,
} from '@/lib/vacations';

// ================================
// Medidas (mm)
// ================================

const PAGE_W = 215.9;
const PAGE_H = 279.4;
const HALF_H = PAGE_H / 2;
const X0 = 10;
const FORM_W = PAGE_W - X0 * 2;
/** Donde empieza el recuadro del formato dentro de su media hoja. */
const TOP = 19;

const FONT = 'helvetica';
const GRAY: [number, number, number] = [214, 214, 214];
const THIN = 0.2;
const THICK = 0.5;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any;

// ================================
// Ayudas de dibujo
// ================================

/** Escribe `text` centrado en `cx`, bajando la letra hasta que quepa en `maxW`. */
function fitCentered(
  doc: Doc,
  text: string,
  cx: number,
  y: number,
  maxW: number,
  size: number,
  style: 'normal' | 'bold' = 'normal',
): void {
  if (!text) return;
  doc.setFont(FONT, style);
  let current = size;
  doc.setFontSize(current);
  while (current > 5 && doc.getTextWidth(text) > maxW) {
    current -= 0.5;
    doc.setFontSize(current);
  }
  doc.text(text, cx, y, { align: 'center' });
}

function label(doc: Doc, text: string, x: number, y: number, size = 6): void {
  doc.setFont(FONT, 'normal');
  doc.setFontSize(size);
  doc.text(text, x, y);
}

function centered(
  doc: Doc,
  text: string,
  cx: number,
  y: number,
  size: number,
  style: 'normal' | 'bold' = 'normal',
): void {
  doc.setFont(FONT, style);
  doc.setFontSize(size);
  doc.text(text, cx, y, { align: 'center' });
}

function box(doc: Doc, x: number, y: number, w: number, h: number, width = THIN): void {
  doc.setLineWidth(width);
  doc.rect(x, y, w, h, 'S');
}

function grayBand(doc: Doc, x: number, y: number, w: number, h: number): void {
  doc.setFillColor(GRAY[0], GRAY[1], GRAY[2]);
  doc.setLineWidth(THIN);
  doc.rect(x, y, w, h, 'FD');
}

/** Una casilla redonda de la banda «Vacaciones a disfrutar», con su valor en la franja central. */
function valueBox(doc: Doc, x: number, y: number, w: number, h: number, value: string): void {
  doc.setLineWidth(THIN);
  doc.roundedRect(x, y, w, h, 2, 2, 'S');
  const bandTop = y + h * 0.38;
  const bandBottom = y + h * 0.64;
  doc.setLineWidth(THICK);
  doc.line(x, bandTop, x + w, bandTop);
  doc.line(x, bandBottom, x + w, bandBottom);
  fitCentered(doc, value, x + w / 2, bandBottom - 1.3, w - 2, 10, 'bold');
}

/** Encabezado «DIA | MES | AÑO» sobre una casilla de fecha. */
function dateHeader(doc: Doc, x: number, y: number, w: number): void {
  const third = w / 3;
  doc.setLineWidth(THIN);
  doc.line(x, y, x + w, y);
  doc.line(x, y, x, y + 3);
  doc.line(x + third, y, x + third, y + 3);
  doc.line(x + third * 2, y, x + third * 2, y + 3);
  doc.line(x + w, y, x + w, y + 3);
  ['DIA', 'MES', 'AÑO'].forEach((text, i) => {
    centered(doc, text, x + third * i + third / 2, y + 2.4, 5.5);
  });
}

// ================================
// El formato
// ================================

function drawForm(doc: Doc, data: VacationFormData, offsetY: number): void {
  const right = X0 + FORM_W;
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);

  // ---------- Título ----------
  const titleX = X0 + FORM_W * 0.56;
  const titleY = offsetY + 8;
  doc.setFillColor(GRAY[0], GRAY[1], GRAY[2]);
  doc.rect(titleX, titleY, right - titleX, 7.5, 'F');
  doc.setLineWidth(THICK);
  doc.line(titleX, titleY + 7.5, right, titleY + 7.5);
  centered(
    doc,
    'SOLICITUD Y CONSTANCIA DE VACACIONES',
    titleX + (right - titleX) / 2,
    titleY + 5.6,
    10,
    'bold',
  );

  let y = offsetY + TOP;
  const formTop = y;

  // ---------- Renglón 1: nombre, número, fechas ----------
  const h1 = 12;
  const xNumber = X0 + FORM_W * 0.555;
  const xHire = X0 + FORM_W * 0.745;
  const xRequest = X0 + FORM_W * 0.872;
  label(doc, 'NOMBRE DEL EMPLEADO', X0 + 1, y + 2.8, 6);
  label(doc, '(Apellido Paterno, Materno y Nombres)', X0 + 33, y + 2.8, 5.5);
  const typeX = X0 + FORM_W * 0.42;
  fitCentered(doc, data.employeeName, X0 + (typeX - X0) / 2, y + 8.2, typeX - X0 - 4, 10, 'bold');
  // Casillas sindicalizado / confianza.
  const tick = 3.6;
  (
    [
      ['sindicalizado', 'SINDICALIZADO', y + 4.4],
      ['confianza', 'CONFIANZA', y + 4.4 + tick],
    ] as const
  ).forEach(([key, text, top]) => {
    box(doc, typeX, top, tick + 0.6, tick);
    if (data.employeeType === key) {
      centered(doc, 'X', typeX + (tick + 0.6) / 2, top + 2.8, 7.5, 'bold');
    }
    doc.setFont(FONT, 'bold');
    doc.setFontSize(5.5);
    doc.text(text, typeX + tick + 1.4, top + 2.6);
  });
  doc.setLineWidth(THIN);
  doc.line(xNumber, y, xNumber, y + h1);
  centered(doc, 'No. EMPLEADO', xNumber + (xHire - xNumber) / 2, y + 3.4, 6);
  fitCentered(
    doc,
    data.employeeNumber,
    xNumber + (xHire - xNumber) / 2,
    y + 8.4,
    xHire - xNumber - 3,
    10,
  );
  (
    [
      [xHire, xRequest, 'FECHA INGRESO', formShortDate(data.hireDate)],
      [xRequest, right, 'FECHA SOLICITUD', formShortDate(data.requestDate)],
    ] as const
  ).forEach(([from, to, title, value]) => {
    const w = to - from;
    doc.setLineWidth(THICK);
    doc.line(from, y, from, y + h1);
    doc.setLineWidth(THIN);
    doc.line(from, y + 3.6, to, y + 3.6);
    centered(doc, title, from + w / 2, y + 2.7, 6);
    ['DIA', 'MES', 'AÑO'].forEach((text, i) => {
      centered(doc, text, from + (w / 3) * i + w / 6, y + 6.3, 5.5);
    });
    fitCentered(doc, value, from + w / 2, y + 10.4, w - 2, 9);
  });
  y += h1;
  doc.setLineWidth(THIN);
  doc.line(X0, y, right, y);

  // ---------- Renglones 2 y 3: dirección, departamento, puesto, residencia ----------
  const xMid = X0 + FORM_W * 0.525;
  (
    [
      [12, 'DIRECCION', data.division, 'DEPARTAMENTO', data.department],
      [11, 'PUESTO', data.jobPosition, 'LUGAR DE RESIDENCIA', data.residence],
    ] as const
  ).forEach(([h, leftLabel, leftValue, rightLabel, rightValue]) => {
    label(doc, leftLabel, X0 + 1, y + 2.8, 6);
    fitCentered(doc, formUpper(leftValue), X0 + (xMid - X0) / 2, y + h - 3.6, xMid - X0 - 6, 10);
    label(doc, rightLabel, xMid + 1, y + 2.8, 6);
    fitCentered(
      doc,
      formUpper(rightValue),
      xMid + (right - xMid) / 2,
      y + h - 3.6,
      right - xMid - 6,
      10,
    );
    doc.setLineWidth(THIN);
    doc.line(xMid, y, xMid, y + h);
    y += h;
    doc.line(X0, y, right, y);
  });

  // ---------- Banda «Vacaciones a disfrutar» ----------
  grayBand(doc, X0, y, FORM_W, 3.5);
  centered(doc, 'VACACIONES A DISFRUTAR', X0 + FORM_W / 2, y + 2.6, 6.5, 'bold');
  y += 3.5;

  const h4 = 26;
  const boxTop = y + 8;
  const boxH = h4 - 9.5;
  const at = (fraction: number) => X0 + FORM_W * fraction;
  // Fechas.
  (
    [
      [at(0.139), at(0.304), 'A partir de :', formSlashDate(data.startDate)],
      [at(0.331), at(0.49), 'Hasta :', formSlashDate(data.endDate)],
    ] as const
  ).forEach(([from, to, title, value]) => {
    centered(doc, title, from + (to - from) / 2, y + 3.4, 8);
    dateHeader(doc, from, y + 5, to - from);
    valueBox(doc, from, boxTop, to - from, boxH, value);
  });
  // Días, periodo, saldo y semana.
  centered(doc, 'Numero de Días :', at(0.5675), y + 6.6, 7.5);
  valueBox(doc, at(0.516), boxTop, at(0.619) - at(0.516), boxH, formDays(data.days));
  centered(doc, 'Correspondiente al', at(0.7025), y + 3.4, 7.5);
  centered(doc, 'Periodo (año) :', at(0.7025), y + 6.6, 7.5);
  valueBox(doc, at(0.646), boxTop, at(0.759) - at(0.646), boxH, data.periodLabel);
  centered(doc, 'Dias pendientes', at(0.8365), y + 3.4, 7.5);
  centered(doc, 'saldo a disfrutar :', at(0.8365), y + 6.6, 7.5);
  valueBox(
    doc,
    at(0.785),
    boxTop,
    at(0.888) - at(0.785),
    boxH,
    data.remainingDays === null ? '' : formDays(data.remainingDays),
  );
  centered(doc, 'semana', at(0.941), y + 5, 5.5);
  valueBox(doc, at(0.916), boxTop, at(0.966) - at(0.916), boxH, '');
  y += h4;

  // ---------- Nota de regreso ----------
  grayBand(doc, X0, y, FORM_W, 5);
  const note = formReturnNote(data.returnDate);
  fitCentered(doc, `Nota: ${note}`.trim(), X0 + FORM_W / 2, y + 3.6, FORM_W - 8, 8, 'bold');
  y += 5;

  // ---------- Leyenda ----------
  grayBand(doc, X0, y, FORM_W, 11);
  const legal = [
    'HAGO CONSTAR QUE LAS VACACIONES A QUE TENGO DERECHO, ME SON OTORGADAS DE ACUERDO AL CONTRATO INDIVIDUAL DE',
    `TRABAJO QUE AL EFECTO TENGO CELEBRADO CON  ${formUpper(data.employer)}  Y/O AL CONTRATO COLECTIVO DE TRABAJO Y`,
    'QUE CORRESPONDEN PRECISAMENTE AL PERIODO ARRIBA MENCIONADO.',
  ];
  legal.forEach((line, i) => {
    fitCentered(doc, line, X0 + FORM_W / 2, y + 3.2 + i * 3.1, FORM_W - 10, 6.5);
  });
  y += 11;

  // ---------- Firmas ----------
  const hSign = 18;
  const signEdges = [0, 0.277, 0.518, 0.78, 1].map((f) => X0 + FORM_W * f);
  const signTexts: { top: string; bottom: string[] }[] = [
    { top: 'DE CONFORMIDAD TRABAJADOR', bottom: ['NOMBRE Y FIRMA'] },
    { top: 'AUTORIZACION', bottom: ['JEFE INMEDIATO', 'NOMBRE Y FIRMA'] },
    { top: 'AUTORIZACION', bottom: ['SUBDIRECTOR/DIRECTOR', 'NOMBRE Y FIRMA'] },
    { top: '', bottom: ['Vo. Bo.', 'NOMBRE Y FIRMA'] },
  ];
  signTexts.forEach((cell, i) => {
    const from = signEdges[i];
    const to = signEdges[i + 1];
    const cx = from + (to - from) / 2;
    if (cell.top) centered(doc, cell.top, cx, y + 3, 5.5);
    cell.bottom
      .slice()
      .reverse()
      .forEach((text, k) => centered(doc, text, cx, y + hSign - 1.4 - k * 2.8, 5.5));
    if (i > 0) {
      doc.setLineWidth(THIN);
      doc.line(from, y, from, y + hSign);
    }
  });
  y += hSign;
  doc.setLineWidth(THIN);
  doc.line(X0, y, right, y);

  // ---------- Observaciones ----------
  doc.setFont(FONT, 'bold');
  doc.setFontSize(6);
  doc.text('OBSERVACIONES', X0 + 1, y + 2.6);
  const observations = (data.observations ?? '').trim().replace(/\s+/g, ' ');
  if (observations) {
    doc.setFont(FONT, 'normal');
    doc.setFontSize(6);
    const [first] = doc.splitTextToSize(observations, FORM_W - 26) as string[];
    doc.text(first, X0 + 21, y + 2.6);
  }
  y += 3.5;
  doc.line(X0, y, right, y);

  const hPay = 11;
  const payEdges = [0, 0.274, 0.328, 0.434, 0.634, 0.649, 0.78, 1].map((f) => X0 + FORM_W * f);
  payEdges.slice(1, -1).forEach((x) => {
    doc.setLineWidth(THIN);
    doc.line(x, y, x, y + hPay);
  });
  centered(doc, 'Importe pagado', (payEdges[0] + payEdges[1]) / 2, y + 3.2, 7);
  centered(doc, 'Vacaciones adicionales', (payEdges[0] + payEdges[1]) / 2, y + 6.4, 7);
  label(doc, 'Dias', payEdges[0] + 1, y + hPay - 1.2, 6.5);
  label(doc, '$', payEdges[0] + 22, y + hPay - 1.2, 6.5);
  centered(doc, 'semana', (payEdges[1] + payEdges[2]) / 2, y + 3, 5.5);
  label(doc, 'SD', payEdges[2] + 1, y + 3, 6.5);
  label(doc, '$', payEdges[2] + 1, y + hPay - 2.4, 6.5);
  centered(doc, 'Importe a pagar', (payEdges[3] + payEdges[4]) / 2, y + 3.2, 7);
  centered(doc, 'Vacaciones disfrutadas', (payEdges[3] + payEdges[4]) / 2, y + 6.4, 7);
  label(doc, '$', payEdges[3] + 1, y + hPay - 1.2, 6.5);
  // Las tres casillas chicas.
  [1, 2].forEach((k) => {
    doc.line(payEdges[5], y + (hPay / 3) * k, payEdges[6], y + (hPay / 3) * k);
  });
  centered(doc, 'SOLO INCIDENCIA', (payEdges[6] + payEdges[7]) / 2, y + hPay / 2 + 1.2, 8, 'bold');
  y += hPay;

  // ---------- Marco ----------
  box(doc, X0, formTop, FORM_W, y - formTop, THICK);

  if (data.folio) {
    doc.setFont(FONT, 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(110, 110, 110);
    doc.text(`Folio ${data.folio}`, X0, y + 3);
    doc.setTextColor(0, 0, 0);
  }
}

/** Arma el PDF del formato y devuelve el Blob. */
export async function generateVacationFormPdf(data: VacationFormData): Promise<Blob> {
  const { jsPDF: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

  drawForm(doc, data, 0);
  if (data.copies === 2) {
    // Línea de corte entre las dos copias.
    doc.setDrawColor(150, 150, 150);
    doc.setLineWidth(THIN);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.line(4, HALF_H, PAGE_W - 4, HALF_H);
    doc.setLineDashPattern([], 0);
    drawForm(doc, data, HALF_H);
  }
  return doc.output('blob') as Blob;
}

/** Nombre del archivo: «vacaciones-92-VAC-2026-000012.pdf». */
export function vacationFormFilename(data: Pick<VacationFormData, 'employeeNumber' | 'folio'>) {
  const safe = (text: string) => text.replace(/[^A-Za-z0-9_-]/g, '');
  return ['vacaciones', safe(data.employeeNumber), safe(data.folio ?? '')]
    .filter(Boolean)
    .join('-')
    .concat('.pdf');
}

/** Arma el formato y lo descarga. */
export async function downloadVacationFormPdf(data: VacationFormData): Promise<void> {
  const blob = await generateVacationFormPdf(data);
  saveBlob(blob, vacationFormFilename(data), 'application/pdf');
}

/**
 * Arma el formato y lo abre en otra pestaña para imprimirlo. La pestaña se abre
 * ANTES de armar el PDF (dentro del clic) para que el navegador no la bloquee;
 * si aun así la bloquea, el archivo se descarga.
 */
export async function openVacationFormPdf(data: VacationFormData): Promise<'opened' | 'downloaded'> {
  const tab = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  try {
    const blob = await generateVacationFormPdf(data);
    if (!tab) {
      saveBlob(blob, vacationFormFilename(data), 'application/pdf');
      return 'downloaded';
    }
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    tab.location.href = url;
    // La pestaña ya cargó el archivo: se libera la memoria al rato.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return 'opened';
  } catch (error) {
    tab?.close();
    throw error;
  }
}
