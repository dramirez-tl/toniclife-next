// raw-materials-print.ts - Hoja imprimible de un movimiento de materia prima
// (entrada, salida, merma, traspaso o ajuste), para anexarla al archivo del
// insumo (pedido de Materia Prima, 22-dic-2026): folio del movimiento, fecha,
// los datos de la entrada (folio interno, proveedor, factura) o de la salida
// (lote de producción, producto, quién solicitó), las partidas con su lote,
// cantidad, costo unitario e importe, y el total.
//
// Lógica pura: aquí solo se arma el HTML. Lo imprime `printHtml`
// (lib/delivery-print) en una ventana propia, sin los estilos del admin, en
// tamaño carta. Esa ventana no hereda el tamaño de letra del admin: el llamador
// pasa `fontScale` (Preferencias → tamaño de letra).

import type { RawMovementDetail, RawMovementLine, WasteReason } from '@/types/raw-materials';
import { formatDay, formatInstant, formatUnitCost, quantityParts } from './raw-materials';

/** Entra todo, sale todo, o trae de los dos (ajuste por inventario físico). */
export type SheetDirection = 'in' | 'out' | 'mixed';

export interface MovementSheetOptions {
  /** Etiquetas de los motivos de merma que manda el API. */
  wasteLabels?: Partial<Record<WasteReason, string>>;
  /** Preferencias → tamaño de letra (1 = normal). */
  fontScale?: number;
  /** Momento de la impresión (ISO). Por omisión, ahora. */
  printedAt?: string;
}

export interface SheetField {
  label: string;
  value: string;
  /** Segundo renglón, más chico (la fecha y hora de la captura). */
  sub?: string;
}

/** Las cantidades vienen con signo: positivo entra, negativo sale. */
export function sheetDirection(lines: readonly Pick<RawMovementLine, 'quantity'>[]): SheetDirection {
  const enters = lines.some((l) => l.quantity > 0);
  const leaves = lines.some((l) => l.quantity < 0);
  if (enters && leaves) return 'mixed';
  return leaves ? 'out' : 'in';
}

/** Importe de la partida: cantidad × costo unitario, a centavos. null = sin costo capturado. */
export function lineAmount(line: Pick<RawMovementLine, 'quantity' | 'unitCost'>): number | null {
  if (line.unitCost === null || line.unitCost === undefined) return null;
  return Math.round(Math.abs(line.quantity) * line.unitCost * 100) / 100;
}

/**
 * Total del documento: el que calcula el API (el mismo que se ve en pantalla);
 * si no lo manda, la suma de los importes. null = ninguna partida tiene costo.
 */
export function sheetTotal(data: Pick<RawMovementDetail, 'value' | 'lines'>): number | null {
  if (data.value !== null && data.value !== undefined) return data.value;
  const amounts = data.lines.map(lineAmount).filter((a): a is number => a !== null);
  if (amounts.length === 0) return null;
  return Math.round(amounts.reduce((sum, a) => sum + a, 0) * 100) / 100;
}

const DASH = '—';

/**
 * Datos del encabezado. En una entrada por compra SIEMPRE van folio interno,
 * proveedor y factura (con raya si faltan: así se ve que no se capturaron), y
 * en una salida a producción el lote, el producto y quién solicitó. En los
 * demás movimientos solo lo que venga.
 */
export function sheetFields(
  data: RawMovementDetail,
  wasteLabels?: Partial<Record<WasteReason, string>>,
): SheetField[] {
  const fields: SheetField[] = [
    { label: 'Fecha del movimiento', value: formatDay(data.occurredOn) },
    { label: 'Almacén', value: [data.warehouseCode, data.warehouseName].filter(Boolean).join(' · ') },
  ];
  const add = (label: string, value: string | null | undefined, always = false) => {
    const text = (value ?? '').trim();
    if (text || always) fields.push({ label, value: text || DASH });
  };
  const isPurchase = data.type === 'purchase_entry';
  const isIssue = data.type === 'production_issue';
  const product = [data.productCode, data.productName]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' · ');

  add('Folio interno', data.internalReference, isPurchase);
  add('Proveedor', data.supplierName, isPurchase);
  add('Factura o remisión', data.supplierInvoice, isPurchase);
  add('Lote de producción', data.productionLot, isIssue);
  add('Producto', product, isIssue);
  add('Solicitó', data.requestedByName, isIssue);
  if (data.wasteReason) add('Motivo de la merma', wasteLabels?.[data.wasteReason] ?? data.wasteReason);
  add('Traspaso', data.transferFolio);
  add('Inventario físico', data.countFolio);
  fields.push({
    label: 'Capturó',
    value: (data.createdByName ?? '').trim() || 'Sin nombre',
    sub: formatInstant(data.createdAt),
  });
  return fields;
}

/** Quién firma, según si el insumo entra al almacén, sale o es un ajuste. */
export function sheetSignatures(direction: SheetDirection): [string, string, string] {
  if (direction === 'in') return ['Recibió en almacén', 'Revisó', 'Autorizó'];
  if (direction === 'out') return ['Entregó (almacén)', 'Recibió', 'Autorizó'];
  return ['Elaboró', 'Revisó', 'Autorizó'];
}

const KICKER: Record<SheetDirection, string> = {
  in: 'Entrada de materia prima',
  out: 'Salida de materia prima',
  mixed: 'Ajuste de materia prima',
};

function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** «$1,234.50» (la moneda va en el encabezado de la columna). */
function money(value: number): string {
  const text = Math.abs(value).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${value < 0 ? '−' : ''}$${text}`;
}

/** Escala segura (1 si viene algo raro). */
function scaleOf(fontScale?: number): number {
  return typeof fontScale === 'number' && Number.isFinite(fontScale) && fontScale >= 1 && fontScale <= 2
    ? fontScale
    : 1;
}

const sheetCss = (scale: number) => `
  :root { --s: ${scale}; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; padding: 18px; font-size: calc(12px * var(--s)); }
  .top { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; border-bottom: 2px solid #111; padding-bottom: 8px; }
  .kicker { font-size: calc(10px * var(--s)); letter-spacing: .08em; text-transform: uppercase; color: #555; }
  h1 { font-size: calc(20px * var(--s)); margin: 2px 0 0; }
  .folio { text-align: right; }
  .folio .n { font-family: "Courier New", Courier, monospace; font-size: calc(20px * var(--s)); font-weight: bold; white-space: nowrap; }
  .muted { color: #555; font-size: calc(11px * var(--s)); }
  .fields { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 16px; border: 1px solid #bbb; border-radius: 6px; padding: 10px 12px; margin-top: 10px; }
  .fields .l { font-size: calc(9.5px * var(--s)); text-transform: uppercase; letter-spacing: .05em; color: #555; }
  .fields .v { font-size: calc(13px * var(--s)); font-weight: bold; overflow-wrap: anywhere; }
  .fields .wide { grid-column: 1 / -1; }
  .fields .wide .v { font-weight: normal; }
  .alert { border: 2px solid #111; padding: 8px 10px; margin-top: 10px; font-weight: bold; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border-bottom: 1px solid #ccc; padding: 5px 6px; text-align: left; vertical-align: top; }
  th { background: #f0f0f0; border-top: 1px solid #111; border-bottom: 1px solid #111; font-size: calc(10px * var(--s)); text-transform: uppercase; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  td.code { font-family: "Courier New", Courier, monospace; font-weight: bold; white-space: nowrap; }
  td .sub { display: block; color: #555; font-size: calc(10.5px * var(--s)); }
  tfoot td { border-top: 2px solid #111; border-bottom: 0; font-weight: bold; font-size: calc(13px * var(--s)); }
  .note { margin-top: 6px; }
  .sign { margin-top: 56px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 28px; text-align: center; font-size: calc(11px * var(--s)); break-inside: avoid; page-break-inside: avoid; }
  .sign div { border-top: 1px solid #111; padding-top: 4px; }
  .sign span { display: block; color: #555; font-size: calc(10px * var(--s)); }
  .foot { margin-top: 18px; display: flex; justify-content: space-between; gap: 12px; color: #666; font-size: calc(10px * var(--s)); }
  @page { size: letter; margin: 12mm; }
  @media print {
    body { padding: 0; }
    th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`;

/** La hoja completa (HTML) de un movimiento de materia prima. */
export function buildMovementSheetHtml(data: RawMovementDetail, options: MovementSheetOptions = {}): string {
  const direction = sheetDirection(data.lines);
  const total = sheetTotal(data);
  const withCost = data.lines.filter((l) => lineAmount(l) !== null).length;
  const withoutCost = data.lines.length - withCost;
  // Sin ningún costo capturado, las columnas de dinero no se imprimen (saldrían puras rayas).
  const showMoney = withCost > 0;
  const cols = showMoney ? 8 : 6;

  const fields = sheetFields(data, options.wasteLabels)
    .map(
      (f) =>
        `<div><div class="l">${esc(f.label)}</div><div class="v">${esc(f.value)}</div>${f.sub ? `<div class="muted">${esc(f.sub)}</div>` : ''}</div>`,
    )
    .join('');
  const notes = (data.notes ?? '').trim();

  const rows = data.lines
    .map((line, index) => {
      const qty = quantityParts(Math.abs(line.quantity), line.unit);
      // En un ajuste hay partidas que suben y partidas que bajan: ahí sí va el signo.
      const sign = direction === 'mixed' && line.quantity !== 0 ? (line.quantity > 0 ? '+' : '−') : '';
      const amount = lineAmount(line);
      const moneyCells = showMoney
        ? `<td class="num">${line.unitCost === null ? DASH : esc(formatUnitCost(line.unitCost, line.unit))}</td><td class="num">${amount === null ? DASH : esc(money(amount))}</td>`
        : '';
      return `
      <tr>
        <td class="num">${index + 1}</td>
        <td class="code">${esc(line.code)}</td>
        <td>${esc(line.name)}${line.notes ? `<span class="sub">${esc(line.notes)}</span>` : ''}</td>
        <td>${esc(line.lotNumber)}</td>
        <td>${line.expirationDate ? esc(formatDay(line.expirationDate)) : 'Sin caducidad'}</td>
        <td class="num">${sign}${esc(qty.main)}${qty.alt ? `<span class="sub">${sign}${esc(qty.alt)}</span>` : ''}</td>${moneyCells}
      </tr>`;
    })
    .join('');

  const count = `${data.lines.length} ${data.lines.length === 1 ? 'partida' : 'partidas'}`;
  const foot = showMoney
    ? `<tfoot><tr><td colspan="6">${count}</td><td class="num">Total</td><td class="num">${total === null ? DASH : esc(money(total))}</td></tr></tfoot>`
    : `<tfoot><tr><td colspan="${cols}">${count}</td></tr></tfoot>`;

  const costNote = !showMoney
    ? '<p class="muted note">Este movimiento no tiene costos capturados.</p>'
    : withoutCost > 0
      ? `<p class="muted note">${withoutCost} ${withoutCost === 1 ? 'partida no tiene' : 'partidas no tienen'} costo capturado y no ${withoutCost === 1 ? 'entra' : 'entran'} en el total.</p>`
      : '';

  const cancelled = data.cancelledAt
    ? `<div class="alert">CANCELADO el ${esc(formatInstant(data.cancelledAt))}${data.cancelledByName ? ` por ${esc(data.cancelledByName)}` : ''}${data.cancelReason ? `: ${esc(data.cancelReason)}` : ''}${data.reversedBy ? ` · Movimiento inverso ${esc(data.reversedBy.folio)}` : ''}</div>`
    : '';
  const reversal = data.reversalOf
    ? `<div class="alert">Este movimiento cancela al ${esc(data.reversalOf.folio)}.</div>`
    : '';

  const signatures = sheetSignatures(direction)
    .map((who) => `<div>${esc(who)}<span>Nombre y firma</span></div>`)
    .join('');
  const printedAt = formatInstant(options.printedAt ?? new Date().toISOString());

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(data.folio)} · ${esc(data.typeLabel)}</title><style>${sheetCss(scaleOf(options.fontScale))}</style></head><body>
    <div class="top">
      <div>
        <div class="kicker">Tonic Life · ${esc(KICKER[direction])}</div>
        <h1>${esc(data.typeLabel)}</h1>
      </div>
      <div class="folio">
        <div class="kicker">Folio del movimiento</div>
        <div class="n">${esc(data.folio)}</div>
      </div>
    </div>
    ${cancelled}${reversal}
    <div class="fields">
      ${fields}
      ${notes ? `<div class="wide"><div class="l">Notas</div><div class="v">${esc(notes)}</div></div>` : ''}
    </div>
    <table>
      <thead><tr>
        <th class="num">#</th><th>Clave</th><th>Insumo</th><th>Lote</th><th>Caducidad</th><th class="num">Cantidad</th>${showMoney ? `<th class="num">Costo unitario</th><th class="num">Importe (${esc(data.currencyCode)})</th>` : ''}
      </tr></thead>
      <tbody>${rows || `<tr><td colspan="${cols}" class="muted">Sin partidas</td></tr>`}</tbody>
      ${foot}
    </table>
    ${costNote}
    <div class="sign">${signatures}</div>
    <div class="foot"><span>${esc(data.folio)} · ${esc(data.typeLabel)}</span><span>Impreso el ${esc(printedAt)}</span></div>
  </body></html>`;
}
