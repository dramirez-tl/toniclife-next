// Pausa de inventario para auditoría (Operaciones, 8-dic-2026). Lógica pura de
// la pantalla Inventario › Existencias: textos, permisos y las dos columnas
// nuevas («Vendido en la pausa» y «Debe haber en anaquel»).
//
// 10-dic-2026: la pausa solo detiene lo que descuenta la caja. Las entradas y
// salidas de Inventario sí se registran y mueven el Total; aquí están los
// textos que las cuentan y el aviso cuando el Total no cuadra con ellas.

import type {
  InventoryPauseInfo,
  PauseProductPending,
  PauseSaleRow,
  ReleasePreview,
} from '@/types/inventory-pause';

/** Pausar y liberar piden lo mismo que bloquear la caja para un conteo. */
export function canManageInventoryPause(permissions: string[], roles: string[]): boolean {
  if (roles.includes('super_admin')) return true;
  return permissions.some(
    (p) => p === 'inventory:update' || p === 'inventory:*' || p === '*' || p === '*:*',
  );
}

/** Mensaje del servidor (p. ej. por qué no se puede pausar) o el texto de respaldo. */
export function pauseErrorMessage(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  if (Array.isArray(message)) return typeof message[0] === 'string' && message[0] ? message[0] : fallback;
  return typeof message === 'string' && message ? message : fallback;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

const fmt = (n: number): string =>
  new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(n);

/** «lleva 48 min» / «lleva 1 h 48 min» / «lleva 2 días 3 h». */
export function pauseElapsedText(hours: number): string {
  const totalMinutes = Math.max(0, Math.round((Number.isFinite(hours) ? hours : 0) * 60));
  if (totalMinutes < 60) return `lleva ${totalMinutes} min`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h < 24) return m ? `lleva ${h} h ${m} min` : `lleva ${h} h`;
  const d = Math.floor(h / 24);
  const rest = h % 24;
  return rest ? `lleva ${plural(d, 'día', 'días')} ${rest} h` : `lleva ${plural(d, 'día', 'días')}`;
}

/** Lo pendiente por producto, para cruzarlo con la tabla de existencias. */
export function pendingIndex(
  products: PauseProductPending[] | undefined,
): Map<string, { sold: number; returned: number }> {
  const map = new Map<string, { sold: number; returned: number }>();
  for (const p of products ?? []) map.set(p.productId, { sold: p.sold, returned: p.returned });
  return map;
}

/** Piezas que salieron en la pausa, ya descontando lo devuelto. */
export function netSold(pending?: { sold: number; returned: number }): number {
  if (!pending) return 0;
  return Math.round((pending.sold - pending.returned) * 100) / 100;
}

/** Lo que debe haber físicamente: Total − vendido en la pausa + devuelto. */
export function shelfExpected(onHand: number, pending?: { sold: number; returned: number }): number {
  return Math.round((onHand - netSold(pending)) * 100) / 100;
}

/** «14 ventas · 37 piezas» (+ devoluciones si las hay). */
export function pauseSoldText(
  pause: Pick<InventoryPauseInfo, 'sales' | 'unitsSold' | 'returns' | 'unitsReturned'>,
): string {
  if (pause.sales === 0 && pause.returns === 0) return 'todavía no hay ventas';
  const parts = [
    `${plural(pause.sales, 'venta', 'ventas')} · ${plural(pause.unitsSold, 'pieza', 'piezas')}`,
  ];
  if (pause.returns > 0) {
    parts.push(
      `${plural(pause.returns, 'devolución', 'devoluciones')} · ${plural(pause.unitsReturned, 'pieza', 'piezas')}`,
    );
  }
  return parts.join(' y ');
}

/**
 * «1 entrada, 2 salidas, 1 traspaso recibido y 1 traspaso enviado»
 * registrados durante la pausa. null si no hubo (o si el servidor todavía no
 * los informa).
 */
export function pauseMovementsText(
  counts:
    | { entries?: unknown; exits?: unknown; transfersIn?: unknown; transfersOut?: unknown }
    | null
    | undefined,
): string | null {
  const count = (value: unknown): number => Math.max(0, Math.trunc(Number(value) || 0));
  const entries = count(counts?.entries);
  const exits = count(counts?.exits);
  const transfersIn = count(counts?.transfersIn);
  const transfersOut = count(counts?.transfersOut);
  const parts: string[] = [];
  if (entries > 0) parts.push(plural(entries, 'entrada', 'entradas'));
  if (exits > 0) parts.push(plural(exits, 'salida', 'salidas'));
  if (transfersIn > 0) parts.push(plural(transfersIn, 'traspaso recibido', 'traspasos recibidos'));
  if (transfersOut > 0) parts.push(plural(transfersOut, 'traspaso enviado', 'traspasos enviados'));
  if (parts.length <= 1) return parts[0] ?? null;
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

export function pauseSaleKindLabel(row: Pick<PauseSaleRow, 'kind' | 'sourceType'>): string {
  if (row.kind === 'return') return 'Devolución (venta cancelada)';
  return row.sourceType === 'order' ? 'Pedido en línea entregado en mostrador' : 'Venta de caja';
}

/**
 * Avisos antes de liberar: faltantes y productos cuyo Total no cuadra con lo
 * registrado. Lo que movieron las entradas, salidas y traspasos de la pausa
 * NO es aviso.
 */
export function releaseWarnings(preview: Pick<ReleasePreview, 'shortages' | 'drift'>): string[] {
  const out: string[] = [];
  for (const s of preview.shortages) {
    out.push(
      `${s.code ?? 'Producto'}${s.name ? ` ${s.name}` : ''}: la venta ${s.sourceNumber ?? ''} lleva ${fmt(s.need)} y solo quedan ${fmt(s.before)}; se descontará hasta 0.`
        .replace(/\s+/g, ' ')
        .trim(),
    );
  }
  for (const d of preview.drift) {
    const product = `${d.code ?? 'Producto'}${d.name ? ` ${d.name}` : ''}`;
    out.push(
      typeof d.expected === 'number' && d.expected !== d.atPause
        ? `${product}: con lo registrado en la pausa (entradas, salidas y traspasos) debería haber ${fmt(d.expected)} y hay ${fmt(d.now)}; algo más lo movió.`
        : `${product}: el Total era ${fmt(d.atPause)} al pausar y ahora es ${fmt(d.now)}; algo lo movió durante la pausa.`,
    );
  }
  return out;
}

/** «Se van a descontar 37 piezas de 14 ventas…» */
export function releaseSummaryText(
  preview: Pick<ReleasePreview, 'sales' | 'returns' | 'unitsOut' | 'unitsIn'>,
): string {
  if (preview.sales === 0 && preview.returns === 0) {
    return 'No hubo ventas durante la pausa: al liberar no se descuenta nada.';
  }
  const verb = (n: number): string => (n === 1 ? 'Se va' : 'Se van');
  const parts: string[] = [];
  if (preview.sales > 0) {
    parts.push(
      `${verb(preview.unitsOut)} a descontar ${plural(preview.unitsOut, 'pieza', 'piezas')} de ${plural(preview.sales, 'venta', 'ventas')}`,
    );
  }
  if (preview.returns > 0) {
    parts.push(
      `${parts.length ? 'y a regresar' : `${verb(preview.unitsIn)} a regresar`} ${plural(preview.unitsIn, 'pieza', 'piezas')} de ${plural(preview.returns, 'devolución', 'devoluciones')}`,
    );
  }
  return `${parts.join(' ')}.`;
}

/** ¿La última pausa liberada es reciente (para mostrarla un rato en pantalla)? */
export function lastReleaseIsRecent(releasedAt: string | null | undefined, now: Date, hours = 24): boolean {
  if (!releasedAt) return false;
  const t = Date.parse(releasedAt);
  return Number.isFinite(t) && now.getTime() - t < hours * 3_600_000 && now.getTime() >= t;
}
