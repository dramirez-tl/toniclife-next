// Motivos por los que una sucursal NO facturó un día (candado de la caja a las
// 11:00, POS 2.6.0; Operaciones, 8-dic-2026). Lógica pura de la vista de
// Contabilidad en /admin/facturacion/global.

import type { GlobalWaiverRecord } from '@/types/billing';

/** El motivo vivo de una sucursal y un día (a lo más hay uno). */
export function waiverForDay(
  waivers: GlobalWaiverRecord[] | undefined,
  branchId: string,
  localDate: string,
): GlobalWaiverRecord | null {
  if (!branchId || !localDate) return null;
  return (waivers ?? []).find((w) => w.branchId === branchId && w.localDate === localDate) ?? null;
}

/** «001 · Matriz» / «Matriz» / «—». */
export function waiverBranchLabel(w: Pick<GlobalWaiverRecord, 'branchCode' | 'branchName'>): string {
  const code = (w.branchCode ?? '').trim();
  const name = (w.branchName ?? '').trim();
  if (code && name) return `${code} · ${name}`;
  return name || code || '—';
}

/** «3 tickets» / «1 ticket» / null cuando no se sabe o no había. */
export function waiverTicketsText(w: Pick<GlobalWaiverRecord, 'pendingTickets'>): string | null {
  const n = w.pendingTickets;
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return null;
  return n === 1 ? '1 ticket' : `${n} tickets`;
}

/** Cómo estaba el día cuando se escribió el motivo, en palabras de Contabilidad. */
export function waiverDayStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'ready':
      return 'Estaba lista para emitir';
    case 'blocked':
      return 'Estaba bloqueada';
    case 'pending_reissue':
      return 'Estaba por reexpedir';
    default:
      return '—';
  }
}

/** Más reciente primero; mismo día, por sucursal. */
export function sortWaivers(waivers: GlobalWaiverRecord[]): GlobalWaiverRecord[] {
  return [...waivers].sort(
    (a, b) =>
      b.localDate.localeCompare(a.localDate) ||
      waiverBranchLabel(a).localeCompare(waiverBranchLabel(b), 'es'),
  );
}
