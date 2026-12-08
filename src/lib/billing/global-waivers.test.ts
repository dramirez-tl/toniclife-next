// Motivos por los que una sucursal no facturó un día (vista de Contabilidad).
import { describe, expect, it } from 'vitest';
import type { GlobalWaiverRecord } from '@/types/billing';
import {
  sortWaivers,
  waiverBranchLabel,
  waiverDayStatusLabel,
  waiverForDay,
  waiverTicketsText,
} from './global-waivers';

const waiver = (over: Partial<GlobalWaiverRecord> = {}): GlobalWaiverRecord => ({
  id: 'w1',
  branchId: 'b1',
  branchCode: '901',
  branchName: 'Sucursal de ejemplo',
  localDate: '2026-12-07',
  reason: 'Contabilidad pidió esperar: la venta a gobierno se factura aparte.',
  capturedByName: 'Cajera de ejemplo',
  dayStatus: 'ready',
  pendingTotal: 5911.8,
  pendingTickets: 9,
  createdAt: '2026-12-08T17:05:00.000Z',
  ...over,
});

describe('waiverForDay', () => {
  it('encuentra el motivo de esa sucursal y ese día', () => {
    const list = [waiver(), waiver({ id: 'w2', branchId: 'b2' }), waiver({ id: 'w3', localDate: '2026-12-05' })];
    expect(waiverForDay(list, 'b1', '2026-12-07')?.id).toBe('w1');
    expect(waiverForDay(list, 'b2', '2026-12-07')?.id).toBe('w2');
    expect(waiverForDay(list, 'b1', '2026-12-05')?.id).toBe('w3');
  });

  it('sin motivo, sin sucursal o sin lista: nada', () => {
    expect(waiverForDay([waiver()], 'b1', '2026-12-06')).toBeNull();
    expect(waiverForDay([waiver()], '', '2026-12-07')).toBeNull();
    expect(waiverForDay(undefined, 'b1', '2026-12-07')).toBeNull();
  });
});

describe('textos', () => {
  it('nombra la sucursal con su clave', () => {
    expect(waiverBranchLabel(waiver())).toBe('901 · Sucursal de ejemplo');
    expect(waiverBranchLabel(waiver({ branchCode: null }))).toBe('Sucursal de ejemplo');
    expect(waiverBranchLabel(waiver({ branchName: null }))).toBe('901');
    expect(waiverBranchLabel(waiver({ branchCode: null, branchName: ' ' }))).toBe('—');
  });

  it('cuenta los tickets que quedaron sin facturar', () => {
    expect(waiverTicketsText(waiver())).toBe('9 tickets');
    expect(waiverTicketsText(waiver({ pendingTickets: 1 }))).toBe('1 ticket');
    expect(waiverTicketsText(waiver({ pendingTickets: 0 }))).toBeNull();
    expect(waiverTicketsText(waiver({ pendingTickets: null }))).toBeNull();
  });

  it('dice cómo estaba el día al escribir el motivo', () => {
    expect(waiverDayStatusLabel('ready')).toBe('Estaba lista para emitir');
    expect(waiverDayStatusLabel('blocked')).toBe('Estaba bloqueada');
    expect(waiverDayStatusLabel('pending_reissue')).toBe('Estaba por reexpedir');
    expect(waiverDayStatusLabel(null)).toBe('—');
    expect(waiverDayStatusLabel('otro')).toBe('—');
  });
});

describe('sortWaivers', () => {
  it('lo más reciente primero y, el mismo día, por sucursal; no toca la lista original', () => {
    const list = [
      waiver({ id: 'a', localDate: '2026-12-05', branchCode: '100' }),
      waiver({ id: 'b', localDate: '2026-12-07', branchCode: '300' }),
      waiver({ id: 'c', localDate: '2026-12-07', branchCode: '200' }),
    ];
    expect(sortWaivers(list).map((w) => w.id)).toEqual(['c', 'b', 'a']);
    expect(list.map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });
});
