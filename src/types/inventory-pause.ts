// Pausa de inventario para auditoría (API mig 231; Operaciones, 8-dic-2026):
// las existencias de la sucursal se congelan, la caja sigue vendiendo y lo
// vendido se aplica cuando Operaciones libera.

export interface PauseProductPending {
  productId: string;
  sold: number;
  returned: number;
}

export interface InventoryPauseInfo {
  id: string;
  branchId: string;
  note: string | null;
  startedAt: string;
  startedByName: string | null;
  /** Horas que lleva abierta. */
  hours: number;
  /** Pasó de las horas de aviso (no se libera sola). */
  long: boolean;
  warnHours: number;
  sales: number;
  returns: number;
  unitsSold: number;
  unitsReturned: number;
  products: PauseProductPending[];
}

export interface InventoryPauseStatus {
  /** false = el servidor aún no tiene la migración: la función no se muestra. */
  ready: boolean;
  active: boolean;
  pause: InventoryPauseInfo | null;
  canPause: { allowed: boolean; code: string | null; reason: string | null };
  last: {
    startedAt: string;
    releasedAt: string;
    releasedByName: string | null;
    summary: Record<string, unknown> | null;
  } | null;
}

export interface PauseSaleRow {
  kind: 'sale' | 'return';
  sourceType: 'pos_sale' | 'order';
  sourceId: string;
  sourceNumber: string | null;
  occurredAt: string;
  units: number;
  lines: Array<{
    productId: string;
    code: string | null;
    name: string | null;
    quantity: number;
  }>;
}

export interface ReleasePreviewProduct {
  productId: string;
  code: string | null;
  name: string | null;
  onHand: number;
  sold: number;
  returned: number;
  finalOnHand: number;
}

export interface ReleasePreview {
  sales: number;
  returns: number;
  unitsOut: number;
  unitsIn: number;
  products: ReleasePreviewProduct[];
  shortages: Array<{
    productId: string;
    code: string | null;
    name: string | null;
    sourceNumber: string | null;
    need: number;
    before: number;
  }>;
  /** Productos cuyo Total cambió durante la pausa (no debería haber). */
  drift: Array<{
    productId: string;
    code: string | null;
    name: string | null;
    atPause: number;
    now: number;
  }>;
}

export interface ReleaseResult extends ReleasePreview {
  movements: number;
  releasedAt: string;
}
