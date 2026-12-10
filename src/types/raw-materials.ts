// Materia prima y producción (API /raw-materials, mig 234).
//
// Las cantidades SIEMPRE viajan en la unidad base de la clave (gramos,
// mililitros o piezas). Las fechas son texto AAAA-MM-DD (fecha de negocio).

export type RawMaterialKind = 'raw_material' | 'packaging';
export type RawMaterialUnit = 'g' | 'ml' | 'pza';
export type ExpiryStatus = 'none' | 'expired' | 'soon' | 'warn' | 'ok';

export type ManualMovementType =
  | 'purchase_entry'
  | 'production_issue'
  | 'production_return'
  | 'waste'
  | 'supplier_return'
  | 'other_entry'
  | 'other_exit';

export type MovementType = ManualMovementType | 'transfer_out' | 'transfer_in' | 'count_adjustment';

export type WasteReason =
  | 'expired'
  | 'damaged'
  | 'spill'
  | 'quality_sample'
  | 'process'
  | 'obsolete'
  | 'other';

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

// ---------------------------------------------------------------------------
// Almacenes
// ---------------------------------------------------------------------------

export interface BranchRef {
  id: string;
  code: string | null;
  name: string | null;
}

export interface RawWarehouse {
  id: string;
  code: string;
  name: string;
  currencyCode: string;
  isActive: boolean;
  plantBranch: BranchRef;
  finishedGoodsBranch: BranchRef | null;
}

export interface RawWarehouseRef {
  id: string;
  code: string;
  name: string;
}

export interface RawWarehousesResponse {
  /** Almacenes que el usuario puede operar. */
  items: RawWarehouse[];
  /** Todos los activos (para elegir a dónde se traspasa). */
  destinations: RawWarehouseRef[];
  labels: {
    movements: Record<MovementType, string>;
    waste: Record<WasteReason, string>;
  };
  /** Fecha de negocio (hora Centro) según el servidor. */
  today: string;
}

// ---------------------------------------------------------------------------
// Catálogo y proveedores
// ---------------------------------------------------------------------------

export interface RawMaterialItem {
  id: string;
  code: string;
  name: string;
  kind: RawMaterialKind;
  unit: RawMaterialUnit;
  unitConfirmed: boolean;
  tracksExpiration: boolean;
  minStock: number | null;
  defaultSupplierId: string | null;
  defaultSupplierName: string | null;
  notes: string | null;
  legacyCode: string | null;
  isActive: boolean;
  /** Ya tiene movimientos: la unidad no se puede cambiar. */
  hasMovements: boolean;
  updatedAt: string;
}

export interface RawMaterialLookup {
  id: string;
  code: string;
  name: string;
  kind: RawMaterialKind;
  unit: RawMaterialUnit;
  unitConfirmed: boolean;
  tracksExpiration: boolean;
}

export interface RawMaterialsListQuery {
  search?: string;
  kind?: RawMaterialKind;
  status?: 'active' | 'inactive' | 'all';
  unitPending?: 'true' | 'false';
  page?: number;
  limit?: number;
}

export interface RawMaterialInput {
  code: string;
  name: string;
  kind: RawMaterialKind;
  unit: RawMaterialUnit;
  tracksExpiration?: boolean;
  minStock?: number | null;
  defaultSupplierId?: string | null;
  notes?: string | null;
}

export interface RawMaterialUpdate {
  name?: string;
  kind?: RawMaterialKind;
  unit?: RawMaterialUnit;
  unitConfirmed?: boolean;
  tracksExpiration?: boolean;
  minStock?: number | null;
  defaultSupplierId?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

export type RawSupplierType = 'raw_material' | 'packaging' | 'services' | 'logistics' | 'other';

export interface RawSupplier {
  id: string;
  code: string;
  name: string;
  tradeName: string | null;
  rfc: string | null;
  supplierType: RawSupplierType | null;
  currencyCode: 'MXN' | 'USD' | null;
  notes: string | null;
  isActive: boolean;
}

export interface RawSuppliersQuery {
  search?: string;
  status?: 'active' | 'inactive' | 'all';
  page?: number;
  limit?: number;
}

export interface RawSupplierInput {
  name: string;
  tradeName?: string | null;
  rfc?: string | null;
  supplierType?: RawSupplierType | null;
  currencyCode?: 'MXN' | 'USD' | null;
  notes?: string | null;
  isActive?: boolean;
}

export interface FinishedProductLookup {
  id: string;
  code: string;
  name: string;
}

// ---------------------------------------------------------------------------
// Existencias, lotes y kardex
// ---------------------------------------------------------------------------

export type StockFilter =
  | 'all'
  | 'with_stock'
  | 'no_stock'
  | 'below_min'
  | 'expired'
  | 'expiring'
  | 'blocked';

export interface RawStockQuery {
  warehouseId: string;
  search?: string;
  kind?: RawMaterialKind;
  filter?: StockFilter;
  page?: number;
  limit?: number;
}

export interface RawStockRow {
  rawMaterialId: string;
  code: string;
  name: string;
  kind: RawMaterialKind;
  unit: RawMaterialUnit;
  unitConfirmed: boolean;
  isActive: boolean;
  minStock: number | null;
  quantity: number;
  /** Sin retener y sin caducar. */
  usable: number;
  expired: number;
  expiring: number;
  blocked: number;
  lots: number;
  nextExpiration: string | null;
  nextExpirationStatus: ExpiryStatus;
  belowMin: boolean;
  /** Valor de lo que tiene costo capturado (moneda del almacén). */
  value: number | null;
  missingCost: boolean;
}

export interface RawStockSummary {
  itemsWithStock: number;
  lotsWithStock: number;
  lotsExpired: number;
  lotsExpiringSoon: number;
  lotsExpiringWarn: number;
  lotsBlocked: number;
  itemsBelowMin: number;
  value: number;
  lotsWithoutCost: number;
  soonDays: number;
  warnDays: number;
}

export interface RawStockResponse extends Paged<RawStockRow> {
  summary: RawStockSummary;
  today: string;
  currencyCode: string;
}

export type LotsFilter = 'with_stock' | 'expired' | 'expiring' | 'blocked' | 'all';

export interface RawLotsQuery {
  warehouseId: string;
  rawMaterialId?: string;
  filter?: LotsFilter;
  days?: number;
}

export interface RawLot {
  id: string;
  rawMaterialId: string;
  code: string;
  name: string;
  kind: RawMaterialKind;
  unit: RawMaterialUnit;
  tracksExpiration: boolean;
  lotNumber: string;
  expirationDate: string | null;
  expiryStatus: ExpiryStatus;
  daysToExpiry: number | null;
  quantity: number;
  unitCost: number | null;
  status: 'available' | 'blocked';
  blockReason: string | null;
  blockedAt: string | null;
  blockedByName: string | null;
  supplierName: string | null;
  receivedOn: string | null;
}

export interface RawLotsResponse {
  items: RawLot[];
  today: string;
}

export interface RawLotUpdate {
  expirationDate?: string | null;
  unitCost?: number | null;
  reason: string;
}

export interface RawLotSuggestion {
  allocations: Array<{
    lotId: string;
    lotNumber: string;
    expirationDate: string | null;
    available: number;
    quantity: number;
  }>;
  missing: number;
}

export interface RawKardexQuery {
  warehouseId: string;
  rawMaterialId: string;
  lotId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface RawKardexRow {
  lineId: string;
  movementId: string;
  folio: string;
  type: MovementType;
  occurredOn: string;
  createdAt: string;
  createdByName: string | null;
  lotId: string;
  lotNumber: string;
  /** Con signo: positivo entra, negativo sale. */
  quantity: number;
  unitCost: number | null;
  lotBefore: number;
  lotAfter: number;
  itemBefore: number;
  itemAfter: number;
  productionLot: string | null;
  productName: string | null;
  supplierName: string | null;
  supplierInvoice: string | null;
  notes: string | null;
  isReversal: boolean;
  cancelled: boolean;
}

// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------

export interface RawMovementLineInput {
  rawMaterialId: string;
  lotId?: string;
  lotNumber?: string;
  expirationDate?: string;
  quantity: number;
  unitCost?: number;
  notes?: string;
}

export interface RawMovementInput {
  warehouseId: string;
  type: ManualMovementType;
  occurredOn?: string;
  supplierId?: string;
  supplierInvoice?: string;
  internalReference?: string;
  productionLot?: string;
  productId?: string;
  productName?: string;
  requestedByName?: string;
  wasteReason?: WasteReason;
  notes?: string;
  lines: RawMovementLineInput[];
}

export interface RawMovementsQuery {
  warehouseId: string;
  type?: MovementType;
  direction?: 'in' | 'out';
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface RawMovementListRow {
  id: string;
  folio: string;
  type: MovementType;
  typeLabel: string;
  occurredOn: string;
  createdAt: string;
  createdByName: string | null;
  supplierName: string | null;
  supplierInvoice: string | null;
  internalReference: string | null;
  productionLot: string | null;
  productName: string | null;
  wasteReason: WasteReason | null;
  notes: string | null;
  lines: number;
  /** Clave y nombre cuando el documento trae una sola clave. */
  singleItem: string | null;
  value: number | null;
  cancelled: boolean;
  isReversal: boolean;
}

export interface RawMovementLine {
  id: string;
  lineNo: number;
  rawMaterialId: string;
  code: string;
  name: string;
  unit: RawMaterialUnit;
  lotId: string;
  lotNumber: string;
  expirationDate: string | null;
  /** Con signo: positivo entra, negativo sale. */
  quantity: number;
  unitCost: number | null;
  lotBefore: number;
  lotAfter: number;
  itemBefore: number;
  itemAfter: number;
  notes: string | null;
}

export interface RawMovementDetail {
  id: string;
  folio: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  currencyCode: string;
  type: MovementType;
  typeLabel: string;
  occurredOn: string;
  createdAt: string;
  createdByName: string | null;
  supplierId: string | null;
  supplierName: string | null;
  supplierInvoice: string | null;
  internalReference: string | null;
  productionLot: string | null;
  productId: string | null;
  productCode: string | null;
  productName: string | null;
  requestedByName: string | null;
  wasteReason: WasteReason | null;
  notes: string | null;
  transferId: string | null;
  transferFolio: string | null;
  countId: string | null;
  countFolio: string | null;
  reversalOf: { id: string; folio: string } | null;
  reversedBy: { id: string; folio: string } | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  value: number | null;
  canCancel: boolean;
  lines: RawMovementLine[];
}

// ---------------------------------------------------------------------------
// Traspasos entre almacenes de materia prima
// ---------------------------------------------------------------------------

export type RawTransferStatus = 'in_transit' | 'received' | 'cancelled';

export interface RawTransferInput {
  originWarehouseId: string;
  destinationWarehouseId: string;
  shippedOn?: string;
  notes?: string;
  lines: Array<{ rawMaterialId: string; lotId: string; quantity: number }>;
}

export interface RawTransferReceiveInput {
  receivedOn?: string;
  notes?: string;
  /** Sin partidas se recibe completo. */
  lines?: Array<{ lineId: string; quantityReceived: number }>;
}

export interface RawTransfersQuery {
  warehouseId?: string;
  status?: RawTransferStatus;
  page?: number;
  limit?: number;
}

export interface RawTransferListRow {
  id: string;
  folio: string;
  status: RawTransferStatus;
  originCode: string;
  originName: string;
  destinationCode: string;
  destinationName: string;
  originWarehouseId: string;
  destinationWarehouseId: string;
  shippedOn: string;
  receivedOn: string | null;
  lines: number;
  hasShortage: boolean;
  createdByName: string | null;
}

export interface RawTransfersResponse extends Paged<RawTransferListRow> {
  inTransit: number;
}

export interface RawTransferLine {
  id: string;
  lineNo: number;
  rawMaterialId: string;
  code: string;
  name: string;
  unit: RawMaterialUnit;
  lotNumber: string;
  expirationDate: string | null;
  quantitySent: number;
  quantityReceived: number | null;
  /** Lo que no llegó (null mientras va en camino). */
  shortage: number | null;
}

export interface RawTransferDetail {
  id: string;
  folio: string;
  status: RawTransferStatus;
  origin: RawWarehouseRef;
  destination: RawWarehouseRef;
  shippedOn: string;
  shippingNotes: string | null;
  receivedOn: string | null;
  receptionNotes: string | null;
  receivedAt: string | null;
  receivedByName: string | null;
  createdAt: string;
  createdByName: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  outMovement: { id: string; folio: string } | null;
  inMovement: { id: string; folio: string } | null;
  hasShortage: boolean;
  lines: RawTransferLine[];
  /** Solo en GET /transfers/:id. */
  canReceive?: boolean;
  canCancel?: boolean;
}

// ---------------------------------------------------------------------------
// Inventario físico
// ---------------------------------------------------------------------------

export type RawCountScope = 'full' | 'partial';
export type RawCountStatus = 'draft' | 'applied' | 'cancelled';

export interface RawCountInput {
  warehouseId: string;
  scope: RawCountScope;
  countedOn?: string;
  notes?: string;
}

export interface RawCountLineInput {
  rawMaterialId: string;
  lotNumber: string;
  expirationDate?: string | null;
  countedQuantity: number;
  unitCost?: number | null;
  notes?: string | null;
}

export interface RawCountsQuery {
  warehouseId?: string;
  status?: RawCountStatus;
  page?: number;
  limit?: number;
}

export interface RawCountListRow {
  id: string;
  folio: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  scope: RawCountScope;
  status: RawCountStatus;
  countedOn: string;
  lines: number;
  createdAt: string;
  createdByName: string | null;
  appliedAt: string | null;
  appliedByName: string | null;
}

export interface RawCountLine {
  /** null = lote sin contar que un inventario completo dejaría en cero. */
  id: string | null;
  rawMaterialId: string;
  code: string;
  name: string;
  unit: RawMaterialUnit;
  lotNumber: string;
  expirationDate: string | null;
  countedQuantity: number;
  unitCost: number | null;
  /** En captura: existencia de ahora. Aplicado: la del instante en que se aplicó. */
  systemQuantity: number;
  difference: number;
  isNewLot: boolean;
  uncounted: boolean;
  notes: string | null;
}

export interface RawCountTotals {
  lines: number;
  adjustments: number;
  increases: number;
  decreases: number;
  matches: number;
  newLots: number;
  uncountedLots: number;
}

export interface RawCountDetail {
  id: string;
  folio: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  scope: RawCountScope;
  status: RawCountStatus;
  countedOn: string;
  notes: string | null;
  createdAt: string;
  createdByName: string | null;
  appliedAt: string | null;
  appliedByName: string | null;
  cancelledAt: string | null;
  movement: { id: string; folio: string } | null;
  totals: RawCountTotals;
  lines: RawCountLine[];
}

export interface RawCountImportResult {
  sheet: string;
  /** Renglones con cantidad contada que traía el archivo. */
  read: number;
  /** Renglones con clave pero sin cantidad (no se contaron). */
  blank: number;
  valid: number;
  errors: Array<{ row: number; code: string | null; reason: string }>;
  saved: boolean;
  replaced: boolean;
}

// ---------------------------------------------------------------------------
// Producto terminado (paso por la planta)
// ---------------------------------------------------------------------------

export interface PlantStockRow {
  productId: string;
  code: string;
  name: string;
  onHand: number;
  inTransit: number;
}

export interface PlantDocumentRow {
  id: string;
  number: string;
  kind: 'entry' | 'transfer';
  status: string;
  requestedAt: string;
  items: number;
  quantity: number;
  destinationCode: string | null;
  destinationName: string | null;
}

export interface FinishedGoodsView {
  plant: BranchRef;
  warehouse: BranchRef | null;
  stock: PlantStockRow[];
  totalOnHand: number;
  /** Entradas a la planta que esperan aprobación. */
  pendingEntries: number;
  /** Traspasos de la planta al almacén que no se han recibido. */
  openTransfers: number;
  documents: PlantDocumentRow[];
}
