import { describe, expect, it } from 'vitest';
import type { RawMovementDetail, RawMovementLine } from '@/types/raw-materials';
import {
  buildMovementSheetHtml,
  lineAmount,
  sheetDirection,
  sheetFields,
  sheetSignatures,
  sheetTotal,
} from './raw-materials-print';

// Datos inventados.
function line(over: Partial<RawMovementLine> = {}): RawMovementLine {
  return {
    id: 'l-1',
    lineNo: 1,
    rawMaterialId: 'rm-1',
    code: 'MP001',
    name: 'Polvo de prueba',
    unit: 'g',
    lotId: 'lot-1',
    lotNumber: 'L-2026-01',
    expirationDate: '2028-03-31',
    quantity: 25000,
    unitCost: 0.35,
    lotBefore: 0,
    lotAfter: 25000,
    itemBefore: 0,
    itemAfter: 25000,
    notes: null,
    ...over,
  };
}

function movement(over: Partial<RawMovementDetail> = {}): RawMovementDetail {
  return {
    id: 'm-1',
    folio: 'MPE-2026-000123',
    warehouseId: 'w-1',
    warehouseCode: 'MP-MX',
    warehouseName: 'Almacén de pruebas',
    currencyCode: 'MXN',
    type: 'purchase_entry',
    typeLabel: 'Entrada por compra',
    occurredOn: '2026-12-22',
    createdAt: '2026-12-22T18:05:00.000Z',
    createdByName: 'Persona Inventada',
    supplierId: 's-1',
    supplierName: 'Proveedor Inventado, S.A.',
    supplierInvoice: 'F-9981',
    internalReference: 'EI-0456',
    productionLot: null,
    productId: null,
    productCode: null,
    productName: null,
    requestedByName: null,
    wasteReason: null,
    notes: null,
    transferId: null,
    transferFolio: null,
    countId: null,
    countFolio: null,
    reversalOf: null,
    reversedBy: null,
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    value: 8750,
    canCancel: true,
    lines: [line()],
    ...over,
  };
}

const PRINTED = '2026-12-22T23:30:00.000Z';
const html = (over: Partial<RawMovementDetail> = {}) => buildMovementSheetHtml(movement(over), { printedAt: PRINTED });

describe('sentido del movimiento', () => {
  it('todo positivo entra, todo negativo sale, y con los dos es un ajuste', () => {
    expect(sheetDirection([{ quantity: 10 }, { quantity: 5 }])).toBe('in');
    expect(sheetDirection([{ quantity: -10 }])).toBe('out');
    expect(sheetDirection([{ quantity: -10 }, { quantity: 3 }])).toBe('mixed');
    expect(sheetDirection([])).toBe('in');
  });

  it('firman quien recibe en una entrada y quien entrega en una salida', () => {
    expect(sheetSignatures('in')[0]).toBe('Recibió en almacén');
    expect(sheetSignatures('out').slice(0, 2)).toEqual(['Entregó (almacén)', 'Recibió']);
    expect(sheetSignatures('mixed')[0]).toBe('Elaboró');
  });
});

describe('importes', () => {
  it('el importe de la partida es cantidad × costo unitario, a centavos y sin signo', () => {
    expect(lineAmount({ quantity: 25000, unitCost: 0.35 })).toBe(8750);
    expect(lineAmount({ quantity: -1500, unitCost: 0.012345 })).toBe(18.52);
    expect(lineAmount({ quantity: 300, unitCost: 0 })).toBe(0);
  });

  it('sin costo capturado no hay importe', () => {
    expect(lineAmount({ quantity: 300, unitCost: null })).toBeNull();
  });

  it('el total es el que manda el API; si no lo manda, la suma de las partidas con costo', () => {
    expect(sheetTotal({ value: 8750, lines: [line()] })).toBe(8750);
    expect(
      sheetTotal({ value: null, lines: [line(), line({ quantity: 10, unitCost: 1.005 }), line({ unitCost: null })] }),
    ).toBe(8760.05);
    expect(sheetTotal({ value: null, lines: [line({ unitCost: null })] })).toBeNull();
  });
});

describe('datos del encabezado', () => {
  const labels = (over: Partial<RawMovementDetail> = {}) => sheetFields(movement(over)).map((f) => f.label);

  it('la entrada por compra lleva folio interno, proveedor y factura', () => {
    const fields = sheetFields(movement());
    expect(fields.map((f) => f.label)).toEqual([
      'Fecha del movimiento',
      'Almacén',
      'Folio interno',
      'Proveedor',
      'Factura o remisión',
      'Capturó',
    ]);
    expect(fields.find((f) => f.label === 'Fecha del movimiento')?.value).toBe('22-dic-2026');
    expect(fields.find((f) => f.label === 'Almacén')?.value).toBe('MP-MX · Almacén de pruebas');
    expect(fields.find((f) => f.label === 'Folio interno')?.value).toBe('EI-0456');
  });

  it('en una entrada por compra los tres datos salen aunque falten, con raya', () => {
    const fields = sheetFields(movement({ supplierName: null, supplierInvoice: '  ', internalReference: null }));
    expect(fields.find((f) => f.label === 'Proveedor')?.value).toBe('—');
    expect(fields.find((f) => f.label === 'Factura o remisión')?.value).toBe('—');
    expect(fields.find((f) => f.label === 'Folio interno')?.value).toBe('—');
  });

  it('la salida a producción lleva lote, producto y quién solicitó, y no los datos de proveedor', () => {
    const fields = sheetFields(
      movement({
        type: 'production_issue',
        typeLabel: 'Salida a producción',
        supplierName: null,
        supplierInvoice: null,
        internalReference: null,
        productionLot: 'LP-778',
        productCode: '9999',
        productName: 'Producto inventado',
        requestedByName: null,
      }),
    );
    expect(fields.map((f) => f.label)).toEqual([
      'Fecha del movimiento',
      'Almacén',
      'Lote de producción',
      'Producto',
      'Solicitó',
      'Capturó',
    ]);
    expect(fields.find((f) => f.label === 'Producto')?.value).toBe('9999 · Producto inventado');
    expect(fields.find((f) => f.label === 'Solicitó')?.value).toBe('—');
  });

  it('en los demás movimientos solo va lo que venga', () => {
    expect(
      labels({ type: 'other_entry', supplierName: null, supplierInvoice: null, internalReference: null }),
    ).toEqual(['Fecha del movimiento', 'Almacén', 'Capturó']);
  });

  it('la merma dice su motivo con la etiqueta del API', () => {
    const fields = sheetFields(
      movement({ type: 'waste', supplierName: null, supplierInvoice: null, internalReference: null, wasteReason: 'spill' }),
      { spill: 'Derrame' },
    );
    expect(fields.find((f) => f.label === 'Motivo de la merma')?.value).toBe('Derrame');
  });

  it('quien capturó va con la fecha y hora de la captura (hora Centro) en un segundo renglón', () => {
    // 18:05 UTC = 12:05 hora Centro
    const captured = sheetFields(movement()).find((f) => f.label === 'Capturó');
    expect(captured?.value).toBe('Persona Inventada');
    expect(captured?.sub).toMatch(/^22 dic 2026, 12:05$/);
  });

  it('quien capturó sin nombre no deja el dato vacío', () => {
    const captured = sheetFields(movement({ createdByName: null })).find((f) => f.label === 'Capturó');
    expect(captured?.value).toBe('Sin nombre');
  });
});

describe('hoja del movimiento', () => {
  it('trae folio, tipo, datos de la entrada, la partida con su costo e importe y el total', () => {
    const out = html();
    expect(out).toContain('<title>MPE-2026-000123 · Entrada por compra</title>');
    expect(out).toContain('Tonic Life · Entrada de materia prima');
    expect(out).toContain('<div class="n">MPE-2026-000123</div>');
    expect(out).toContain('Proveedor Inventado, S.A.');
    expect(out).toContain('F-9981');
    expect(out).toContain('EI-0456');
    expect(out).toContain('<td class="code">MP001</td>');
    expect(out).toContain('L-2026-01');
    expect(out).toContain('31-mar-2028');
    expect(out).toContain('25,000 g');
    expect(out).toContain('25 kg');
    expect(out).toContain('$350.00 / kg');
    expect(out).toContain('Importe (MXN)');
    expect(out).toContain('<td class="num">Total</td><td class="num">$8,750.00</td>');
    expect(out).toContain('1 partida<');
    expect(out).toContain('Recibió en almacén');
    expect(out).toContain('size: letter');
  });

  it('una salida imprime las cantidades sin signo y firma quien entrega', () => {
    const out = html({
      type: 'production_issue',
      typeLabel: 'Salida a producción',
      folio: 'MPS-2026-000045',
      lines: [line({ quantity: -1500 })],
      value: 525,
    });
    expect(out).toContain('Tonic Life · Salida de materia prima');
    expect(out).toContain('>1,500 g');
    expect(out).not.toContain('−1,500');
    expect(out).toContain('Entregó (almacén)');
  });

  it('un ajuste marca con signo lo que sube y lo que baja', () => {
    const out = html({
      type: 'count_adjustment',
      typeLabel: 'Ajuste por inventario físico',
      countFolio: 'MPI-2026-000003',
      lines: [line({ quantity: 200 }), line({ id: 'l-2', lineNo: 2, quantity: -50 })],
      value: 87.5,
    });
    expect(out).toContain('Tonic Life · Ajuste de materia prima');
    expect(out).toContain('>+200 g');
    expect(out).toContain('>−50 g');
    expect(out).toContain('MPI-2026-000003');
  });

  it('sin ningún costo no imprime las columnas de dinero y lo dice', () => {
    const out = html({ value: null, lines: [line({ unitCost: null })] });
    expect(out).not.toContain('Costo unitario');
    expect(out).not.toContain('Importe (');
    expect(out).toContain('Este movimiento no tiene costos capturados.');
  });

  it('avisa cuántas partidas quedaron sin costo y fuera del total', () => {
    const out = html({ lines: [line(), line({ id: 'l-2', lineNo: 2, code: 'EM010', unit: 'pza', quantity: 300, unitCost: null })] });
    expect(out).toContain('1 partida no tiene costo capturado y no entra en el total.');
    expect(out).toContain('2 partidas<');
    expect(out).toContain('300 pza');
  });

  it('un movimiento cancelado lo dice arriba, con motivo y movimiento inverso', () => {
    const out = html({
      cancelledAt: '2026-12-22T20:00:00.000Z',
      cancelledByName: 'Otra Persona',
      cancelReason: 'Clave equivocada',
      reversedBy: { id: 'm-2', folio: 'MPE-2026-000124' },
    });
    expect(out).toContain('CANCELADO el ');
    expect(out).toContain('por Otra Persona: Clave equivocada · Movimiento inverso MPE-2026-000124');
  });

  it('el movimiento inverso dice a cuál cancela', () => {
    expect(html({ reversalOf: { id: 'm-0', folio: 'MPE-2026-000122' } })).toContain(
      'Este movimiento cancela al MPE-2026-000122.',
    );
  });

  it('las notas y lo capturado a mano se escapan', () => {
    const out = html({
      notes: 'Llegó <b>mojado</b> & con sello roto',
      supplierName: 'A "B" <C>',
      lines: [line({ name: 'Polvo <script>x</script>', notes: 'ver <i>foto</i>' })],
    });
    expect(out).toContain('Llegó &lt;b&gt;mojado&lt;/b&gt; &amp; con sello roto');
    expect(out).toContain('A &quot;B&quot; &lt;C&gt;');
    expect(out).toContain('Polvo &lt;script&gt;x&lt;/script&gt;');
    expect(out).not.toContain('<script>x</script>');
    expect(out).not.toContain('<i>foto</i>');
  });

  it('la escala de letra va al documento y una escala rara se ignora', () => {
    expect(buildMovementSheetHtml(movement(), { fontScale: 1.25, printedAt: PRINTED })).toContain('--s: 1.25;');
    expect(buildMovementSheetHtml(movement(), { fontScale: 9, printedAt: PRINTED })).toContain('--s: 1;');
  });

  it('dice cuándo se imprimió, en hora Centro', () => {
    // 23:30 UTC = 17:30 hora Centro
    expect(html()).toMatch(/Impreso el 22 dic 2026, 17:30/);
  });
});
