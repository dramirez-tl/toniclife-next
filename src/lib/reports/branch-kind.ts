// CEDIS y CEDEAS por separado en los reportes (Sistemas, 29-nov-2026).
//
// "Las sucursales son CEDIS; los CEDEAS son un tema aparte: el dinero que se genera con ellos no
// llega al momento, cuando en los CEDIS sí se deposita día con día. Quiero que separemos eso, y
// debe ser así en todos los reportes."
//
// CEDEA = la sucursal marcada como tal; CEDIS = todas las demás (sucursales propias, almacenes,
// Call Center). El filtro viaja al API en `branchKind` (cedis | cedea) y no viaja cuando son
// todas. Reglas puras: el sufijo del archivo se arma aquí igual que en el API (Content-Disposition
// no se expone por CORS).

export type BranchKind = 'cedis' | 'cedea';
/** Lo que elige la persona: todas las sucursales o un solo tipo. */
export type BranchKindFilter = 'all' | BranchKind;

export interface BranchKindOption {
  value: BranchKindFilter;
  label: string;
}

/** Opciones del selector, en el orden en que se muestran. */
export const BRANCH_KIND_OPTIONS: readonly BranchKindOption[] = [
  { value: 'all', label: 'Todas' },
  { value: 'cedis', label: 'CEDIS' },
  { value: 'cedea', label: 'CEDEAS' },
];

/** Como se nombra cada grupo en pantallas y archivos. */
export const BRANCH_KIND_LABEL: Readonly<Record<BranchKind, string>> = {
  cedis: 'CEDIS',
  cedea: 'CEDEAS',
};

/** Qué distingue a cada grupo, para el encabezado de su bloque. */
export const BRANCH_KIND_DESCRIPTION: Readonly<Record<BranchKind, string>> = {
  cedis: 'Sucursales propias: depositan su venta día con día',
  cedea: 'Lo cobrado en su caja no llega al momento',
};

/** Orden de los bloques: primero las sucursales propias. */
export const BRANCH_KIND_ORDER: readonly BranchKind[] = ['cedis', 'cedea'];

/** Texto de ayuda junto al selector, según lo elegido. */
export function branchKindHint(filter: BranchKindFilter): string {
  if (filter === 'cedis') return 'Solo CEDIS (sucursales propias, que depositan día con día); sin CEDEAS.';
  if (filter === 'cedea') return 'Solo CEDEAS (lo cobrado en su caja no llega al momento).';
  return 'CEDIS = sucursales propias, que depositan día con día. CEDEAS = su dinero no llega al momento.';
}

/** "CEDEA" / " cedis " → filtro; cualquier otra cosa = todas. */
export function parseBranchKindFilter(raw?: string | null): BranchKindFilter {
  const value = (raw ?? '').trim().toLowerCase();
  return value === 'cedis' || value === 'cedea' ? value : 'all';
}

/** Lo que viaja al API: nada cuando son todas. */
export function branchKindParam(filter?: BranchKindFilter | null): BranchKind | undefined {
  return filter === 'cedis' || filter === 'cedea' ? filter : undefined;
}

/** Sufijo del nombre de los archivos: '' con todas; "_CEDIS" o "_CEDEAS" (igual que el API). */
export function branchKindSuffix(filter?: BranchKindFilter | null): string {
  const kind = branchKindParam(filter);
  return kind ? `_${BRANCH_KIND_LABEL[kind]}` : '';
}

/** Tipo de una sucursal según lo que manda el API (sin dato = CEDIS). */
export function branchKindOf(branch: { isCedea?: boolean | null; branchKind?: string | null }): BranchKind {
  return branch.isCedea === true || branch.branchKind === 'cedea' ? 'cedea' : 'cedis';
}

export interface BranchKindGroup<T> {
  kind: BranchKind;
  label: string;
  description: string;
  branches: T[];
}

/**
 * Parte una lista de sucursales en sus bloques: primero CEDIS, luego CEDEAS. Un tipo sin
 * sucursales no lleva bloque y dentro de cada bloque se conserva el orden recibido.
 */
export function groupBranchesByKind<T extends { isCedea?: boolean | null; branchKind?: string | null }>(
  branches: readonly T[],
): BranchKindGroup<T>[] {
  return BRANCH_KIND_ORDER.map((kind) => ({
    kind,
    label: BRANCH_KIND_LABEL[kind],
    description: BRANCH_KIND_DESCRIPTION[kind],
    branches: branches.filter((b) => branchKindOf(b) === kind),
  })).filter((group) => group.branches.length > 0);
}
