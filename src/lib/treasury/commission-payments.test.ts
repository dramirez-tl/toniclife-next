import { describe, expect, it } from 'vitest';
import {
  IMPORT_MAX_BYTES,
  canRegisterPayment,
  canRevertPayment,
  columnsReadText,
  importFileProblem,
  importNotice,
  importWarnings,
  minPaidAt,
  paidAtProblem,
  registerNotice,
  rejectedGroups,
  revertReasonOk,
  receiptsExportFilename,
} from './commission-payments';
import type {
  CommissionPaymentItemStatus,
  CommissionPaymentResultRow,
  CommissionPaymentsImportFile,
  CommissionPaymentsResult,
  CommissionReceiptRow,
  CommissionVoucherStatus,
} from '@/types/commission-receipts';

// Registrar los depósitos de comisiones, uno por uno y desde el Excel de
// Tesorería (Sistemas, 3-dic-2026). Datos inventados: no son de nadie.

const row = (
  opts: { paid?: boolean; voucher?: CommissionVoucherStatus; issues?: string[]; status?: string } = {},
): CommissionReceiptRow => ({
  commissionId: 'c-1',
  customerId: 'cu-1',
  customerNumber: '2019341',
  customerName: 'Distribuidor Uno',
  ...(opts.status ? { commissionStatus: opts.status } : {}),
  subtotal: 1000,
  isr: 26.17,
  total: 973.83,
  payment: opts.paid ? { id: 'p-1', paidAt: '2026-12-03', reference: null, subtotal: 1000, isr: 26.17, total: 973.83 } : null,
  voucher: opts.paid
    ? { status: opts.voucher ?? 'not_stamped', invoiceId: null, uuid: null, stampedAt: null, error: null, issues: opts.issues ?? [] }
    : null,
});

const resultRow = (status: CommissionPaymentItemStatus, over: Partial<CommissionPaymentResultRow> = {}): CommissionPaymentResultRow => ({
  customerNumber: '2019341',
  customerName: 'Distribuidor Uno',
  status,
  message: status === 'ok' ? null : 'motivo del servidor',
  paidAt: '2026-12-03',
  subtotal: 1000,
  isr: 26.17,
  total: 973.83,
  paymentId: null,
  ...over,
});

const result = (rows: CommissionPaymentResultRow[], applied: boolean, registered = 0): CommissionPaymentsResult => ({
  applied,
  period: { id: 'p75', periodNumber: 75, name: 'NOVIEMBRE 2026', startDate: '2026-11-01', endDate: '2026-11-30', isClosed: true },
  summary: {
    received: rows.length,
    ok: rows.filter((r) => r.status === 'ok').length,
    registered,
    rejected: rows.filter((r) => r.status !== 'ok').length,
    subtotal: 0,
    isr: 0,
    total: 0,
  },
  rows,
});

const file = (over: Partial<CommissionPaymentsImportFile> = {}): CommissionPaymentsImportFile => ({
  name: 'pagos noviembre.xlsx',
  sheet: 'COMISIONES',
  sheets: ['COMISIONES'],
  headerRow: 1,
  columns: { id: 'ID', paidAt: 'FECHA DE PAGO', subtotal: 'GANANCIA', isr: 'ISR', net: 'TOTAL', reference: null },
  read: 3,
  invalid: [],
  ...over,
});

describe('qué se puede hacer con un renglón', () => {
  it('registrar el pago: solo sin pago registrado y con el periodo ya cerrado', () => {
    expect(canRegisterPayment(row(), { isClosed: true })).toBe(true);
    // Periodo abierto: la comisión todavía puede cambiar.
    expect(canRegisterPayment(row(), { isClosed: false })).toBe(false);
    expect(canRegisterPayment(row(), undefined)).toBe(false);
    expect(canRegisterPayment(row({ paid: true }), { isClosed: true })).toBe(false);
  });

  it('quitar el pago: mientras no tenga recibo vigente ni en proceso', () => {
    expect(canRevertPayment(row())).toBe(false);
    expect(canRevertPayment(row({ paid: true }))).toBe(true);
    expect(canRevertPayment(row({ paid: true, issues: ['Falta la CURP'] }))).toBe(true);
    expect(canRevertPayment(row({ paid: true, voucher: 'error' }))).toBe(true);
    expect(canRevertPayment(row({ paid: true, voucher: 'stamped' }))).toBe(false);
    expect(canRevertPayment(row({ paid: true, voucher: 'in_progress' }))).toBe(false);
  });

  it('quitar el pago: ya no, si la comisión pasó a «Pagada»', () => {
    expect(canRevertPayment(row({ paid: true, status: 'calculated' }))).toBe(true);
    expect(canRevertPayment(row({ paid: true, status: 'paid' }))).toBe(false);
    expect(canRevertPayment(row({ paid: true, status: 'reconciled' }))).toBe(false);
  });
});

describe('la fecha del depósito', () => {
  const ctx = { periodEndDate: '2026-11-30', periodName: 'NOVIEMBRE 2026', today: '2026-12-03' };

  it('va del día siguiente al cierre del periodo a hoy', () => {
    expect(minPaidAt('2026-11-30')).toBe('2026-12-01');
    expect(minPaidAt('2026-10-31')).toBe('2026-11-01');
    expect(minPaidAt('2026-12-31')).toBe('2027-01-01');
    expect(minPaidAt(undefined)).toBeUndefined();
    expect(paidAtProblem('2026-12-01', ctx)).toBeNull();
    expect(paidAtProblem('2026-12-03', ctx)).toBeNull();
  });

  it('dice por qué no sirve', () => {
    expect(paidAtProblem('', ctx)).toBe('Captura la fecha en que se hizo el depósito.');
    expect(paidAtProblem('03/12/2026', ctx)).toBe('La fecha no es válida.');
    expect(paidAtProblem('2026-12-04', ctx)).toBe('La fecha del depósito no puede ser posterior a hoy.');
    expect(paidAtProblem('2026-11-30', ctx)).toBe('Debe ser posterior al cierre de NOVIEMBRE 2026 (30/11/2026).');
    expect(paidAtProblem('2026-11-15', ctx)).toBe('Debe ser posterior al cierre de NOVIEMBRE 2026 (30/11/2026).');
  });

  it('en la carga masiva puede ir vacía (cada renglón trae la suya)', () => {
    expect(paidAtProblem('', { ...ctx, required: false })).toBeNull();
    expect(paidAtProblem('2026-12-04', { ...ctx, required: false })).toBe('La fecha del depósito no puede ser posterior a hoy.');
  });

  it('el motivo para quitar un pago va de 3 a 300 caracteres', () => {
    expect(revertReasonOk('  ')).toBe(false);
    expect(revertReasonOk('no')).toBe(false);
    expect(revertReasonOk('Fecha equivocada')).toBe(true);
    expect(revertReasonOk('x'.repeat(301))).toBe(false);
  });
});

describe('avisos al registrar', () => {
  it('uno por uno: quedó, ya estaba o por qué no', () => {
    expect(registerNotice('#2019341 Distribuidor Uno', result([resultRow('ok', { paymentId: 'p-9' })], true, 1))).toEqual({
      tone: 'success',
      text: 'Pago registrado para #2019341 Distribuidor Uno. Ya puedes timbrar su recibo.',
    });
    expect(registerNotice('#2019341 Distribuidor Uno', result([resultRow('already_registered')], true))).toEqual({
      tone: 'info',
      text: 'El pago de #2019341 Distribuidor Uno ya estaba registrado.',
    });
    expect(registerNotice('#2019341 Distribuidor Uno', result([resultRow('bad_date', { message: 'La fecha de pago no puede ser posterior a hoy.' })], true))).toEqual({
      tone: 'error',
      text: 'No se registró el pago de #2019341 Distribuidor Uno: La fecha de pago no puede ser posterior a hoy.',
    });
    // Una vista previa nunca se anuncia como registrada.
    expect(registerNotice('#1 X', result([resultRow('ok')], false)).tone).toBe('error');
  });

  it('en masa: cuántos quedaron y cuál es el siguiente paso', () => {
    const ok = (n: number) => resultRow('ok', { customerNumber: String(n), paymentId: `p-${n}` });
    expect(importNotice(result([ok(1), ok(2)], true, 2))).toEqual({
      tone: 'success',
      text: '2 pagos registrados. Siguiente paso: «Timbrar las listas».',
    });
    expect(importNotice(result([ok(1), resultRow('not_found')], true, 1))).toEqual({
      tone: 'warning',
      text: '1 pago registrado; 1 renglón no se registró. Siguiente paso: «Timbrar las listas».',
    });
    expect(importNotice(result([ok(1), ok(2), resultRow('not_found'), resultRow('bad_date')], true, 2)).text).toBe(
      '2 pagos registrados; 2 renglones no se registraron. Siguiente paso: «Timbrar las listas».',
    );
    expect(importNotice(result([resultRow('not_found')], true, 0))).toEqual({
      tone: 'error',
      text: 'No se registró ningún pago. Revisa los motivos en la vista previa.',
    });
  });

  it('los que no se registran se agrupan por motivo, el más numeroso primero', () => {
    const groups = rejectedGroups([
      resultRow('ok'),
      resultRow('not_asimilados', { customerNumber: '1' }),
      resultRow('amount_mismatch', { customerNumber: '2' }),
      resultRow('not_asimilados', { customerNumber: '3' }),
    ]);
    expect(groups.map((g) => [g.status, g.label, g.rows.map((r) => r.customerNumber)])).toEqual([
      ['not_asimilados', 'No es de asimilados', ['1', '3']],
      ['amount_mismatch', 'El importe no coincide', ['2']],
    ]);
    expect(rejectedGroups([resultRow('ok')])).toEqual([]);
  });
});

describe('el archivo de Excel', () => {
  it('debe ser .xlsx, no estar vacío y pesar 5 MB o menos', () => {
    expect(importFileProblem(null)).toBe('Elige el archivo de Excel con el que se depositó.');
    expect(importFileProblem({ name: 'pagos.xls', size: 1000 })).toMatch(/Debe ser un Excel \.xlsx/);
    expect(importFileProblem({ name: 'pagos.csv', size: 1000 })).toMatch(/Debe ser un Excel \.xlsx/);
    expect(importFileProblem({ name: 'PAGOS NOV.XLSX', size: 1000 })).toBeNull();
    expect(importFileProblem({ name: 'pagos.xlsx', size: IMPORT_MAX_BYTES + 1 })).toMatch(/más de 5 MB/);
    expect(importFileProblem({ name: 'pagos.xlsx', size: 0 })).toBe('El archivo está vacío.');
  });

  it('dice qué columnas leyó', () => {
    expect(columnsReadText(file())).toBe('ID: ID · fecha de pago: FECHA DE PAGO · comisión: GANANCIA · ISR: ISR · neto: TOTAL');
    expect(
      columnsReadText(file({ columns: { id: 'No. Distribuidor', paidAt: null, subtotal: null, isr: null, net: null, reference: 'Referencia' } })),
    ).toBe('ID: No. Distribuidor · referencia: Referencia');
  });

  it('avisa de lo que el archivo no trae', () => {
    expect(importWarnings(file(), '')).toEqual([]);
    const bare = file({ headerRow: 0, columns: { id: 'Columna B', paidAt: null, subtotal: null, isr: null, net: null, reference: null } });
    expect(importWarnings(bare, '')).toEqual([
      'No encontré encabezados en la hoja: tomé la columna b como el ID. Ponle el título «ID» a esa columna para que no haya duda.',
      'El archivo no trae columna de fecha de pago: captura arriba la fecha del depósito y vuelve a ver la vista previa.',
      'El archivo no trae importes (GANANCIA, ISR, TOTAL): no se coteja nada; se registran los importes que calculó el sistema.',
    ]);
    expect(importWarnings(bare, '2026-12-03')[1]).toBe(
      'El archivo no trae columna de fecha de pago: todos los renglones toman la fecha que capturaste (03/12/2026).',
    );
  });

  it('avisa de los renglones cuyo ID no es un número', () => {
    expect(importWarnings(file({ invalid: [{ row: 8, reason: '"59A4" no es un número de distribuidor.' }] }), '')).toEqual([
      'Un renglón trae en la columna del ID algo que no es un número de distribuidor (renglón 8): no se toman en cuenta.',
    ]);
    const many = Array.from({ length: 10 }, (_, i) => ({ row: i + 2, reason: 'x' }));
    expect(importWarnings(file({ invalid: many }), '')[0]).toBe(
      '10 renglones traen en la columna del ID algo que no es un número de distribuidor (renglón 2, 3, 4, 5, 6, 7, 8, 9…): no se toman en cuenta.',
    );
  });
});

describe('el Excel de folios', () => {
  it('se llama como el periodo, sin acentos ni espacios', () => {
    expect(receiptsExportFilename('NOVIEMBRE 2026')).toBe('Recibos_comisiones_NOVIEMBRE_2026.xlsx');
    expect(receiptsExportFilename('  Periodo ñandú / 1 ')).toBe('Recibos_comisiones_Periodo_nandu_1.xlsx');
    expect(receiptsExportFilename('')).toBe('Recibos_comisiones_periodo.xlsx');
    expect(receiptsExportFilename(undefined)).toBe('Recibos_comisiones_periodo.xlsx');
  });
});
