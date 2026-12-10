// Pausa de inventario para auditoría (API mig 231; Operaciones, 8-dic-2026):
// las existencias de la sucursal se congelan, la caja sigue vendiendo y lo
// vendido se aplica cuando Operaciones libera.
//
// Operaciones (10-dic-2026): las entradas y salidas de Inventario sí se
// registran con la sucursal en pausa y mueven el Total. Los campos que las
// cuentan son opcionales: un API anterior no los manda.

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
  /** Entradas y salidas de Inventario aplicadas durante la pausa (ya en el Total). */
  entries?: number;
  exits?: number;
  unitsEntered?: number;
  unitsExited?: number;
  /** Traspasos recibidos durante la pausa (ya en el Total) y sus piezas. */
  transfersIn?: number;
  unitsTransferredIn?: number;
  /** Traspasos enviados durante la pausa (ya fuera del Total) y sus piezas. */
  transfersOut?: number;
  unitsTransferredOut?: number;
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

export interface PauseAdjustedProduct {
  productId: string;
  code: string | null;
  name: string | null;
  atPause: number;
  entered: number;
  exited: number;
  now: number;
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
  /** Entradas y salidas de Inventario aplicadas durante la pausa. */
  entries?: number;
  exits?: number;
  /** Traspasos recibidos y enviados durante la pausa. */
  transfersIn?: number;
  transfersOut?: number;
  /**
   * Productos que movieron esas entradas, salidas y traspasos (ya están en
   * el Total); «entró» suma entradas y traspasos recibidos y «salió», salidas
   * y traspasos enviados.
   */
  adjusted?: PauseAdjustedProduct[];
  /**
   * Productos cuyo Total no cuadra con la foto + lo que entró − lo que salió
   * en la pausa: algo lo movió sin dejar movimiento (no debería haber).
   */
  drift: Array<{
    productId: string;
    code: string | null;
    name: string | null;
    atPause: number;
    /** Lo que debería haber: foto + entradas − salidas. */
    expected?: number;
    now: number;
  }>;
}

export interface ReleaseResult extends ReleasePreview {
  movements: number;
  releasedAt: string;
}
