// La tienda en línea como una sucursal por país en Ventas por sucursal (Sistemas, 4-dic-2026).
//
// "Que tengamos como si fuera una sucursal lo de las ventas en línea y que sea por país: Tienda en
// línea México/Frontera, Tienda en línea Estados Unidos…" Se decidió: TODOS los pedidos en línea
// (también los que se recogen en una sucursal) y solo en Ventas por sucursal (pantalla, CSV y los
// tres Excel), con un interruptor para verlo como antes.
//
// CAMBIO 10-dic-2026 (Contabilidad, vía Sistemas): lo normal vuelve a ser «dentro de cada sucursal».
// Con la tienda aparte, el total de una sucursal en el reporte general (39,178) no coincidía con su
// corte de caja (41,694), que sí trae los pedidos pagados por Stripe. La tienda por país queda como
// la otra opción del interruptor.
//
// El reparto lo hace el API (`onlineAs`): `branch` = dentro de la sucursal que los surte o entrega;
// `store` = cada sucursal trae solo su caja y los pedidos van en la tienda en línea de su país. Al
// API siempre viaja el valor elegido, para no depender de qué responde sin el parámetro. Aquí van
// las reglas puras de la pantalla: el interruptor, los bloques de la tabla (CEDIS, CEDEAS y Tienda
// en línea) y sus textos.

import { BRANCH_KIND_DESCRIPTION, BRANCH_KIND_LABEL, branchKindOf, type BranchKind } from './branch-kind';

/** Cómo van los pedidos en línea: en su tienda (por país) o dentro de cada sucursal. */
export type OnlineAs = 'store' | 'branch';

export interface OnlineAsOption {
  value: OnlineAs;
  label: string;
}

/** Lo normal: los pedidos pagados cuentan en la sucursal que los surte o entrega, como en su corte. */
export const DEFAULT_ONLINE_AS: OnlineAs = 'branch';

/** Opciones del interruptor, en el orden en que se muestran (primero lo normal). */
export const ONLINE_AS_OPTIONS: readonly OnlineAsOption[] = [
  { value: 'branch', label: 'Dentro de cada sucursal' },
  { value: 'store', label: 'Como tienda aparte' },
];

/** "store" / " STORE " → tienda aparte; cualquier otra cosa = dentro de cada sucursal. */
export function parseOnlineAs(raw?: string | null): OnlineAs {
  return (raw ?? '').trim().toLowerCase() === 'store' ? 'store' : DEFAULT_ONLINE_AS;
}

/** Lo que viaja al API: siempre el valor elegido (sin dato, lo normal). */
export function onlineAsParam(mode?: OnlineAs | null): OnlineAs {
  return mode === 'store' ? 'store' : DEFAULT_ONLINE_AS;
}

/** Texto de ayuda junto al interruptor, según lo elegido. */
export function onlineAsHint(mode: OnlineAs): string {
  return mode === 'branch'
    ? 'Cada pedido pagado suma en la sucursal que lo surte o entrega, igual que en su corte de caja.'
    : 'Una tienda por país (México y Frontera juntos) con todos los pedidos; las sucursales, solo su caja.';
}

/** Bloque de la tabla: un tipo de sucursal o la tienda en línea. */
export type SalesBlockKind = BranchKind | 'online';

/** Orden de los bloques: la tienda en línea va al final. */
export const SALES_BLOCK_ORDER: readonly SalesBlockKind[] = ['cedis', 'cedea', 'online'];

/** Como se nombra cada bloque en la pantalla y en el CSV. */
export const SALES_BLOCK_LABEL: Readonly<Record<SalesBlockKind, string>> = {
  ...BRANCH_KIND_LABEL,
  online: 'Tienda en línea',
};

/** Qué distingue a cada bloque, para su encabezado. */
export const SALES_BLOCK_DESCRIPTION: Readonly<Record<SalesBlockKind, string>> = {
  ...BRANCH_KIND_DESCRIPTION,
  online: 'Pedidos pagados en la tienda (tarjeta u OXXO), por país: no pasan por ninguna caja',
};

/** Como se dice el tipo de UN renglón (columna «Tipo de sucursal» del CSV). */
export const SALES_BLOCK_ROW_LABEL: Readonly<Record<SalesBlockKind, string>> = {
  cedis: 'CEDIS',
  cedea: 'CEDEA',
  online: 'Tienda en línea',
};

type BlockRow = { isOnlineStore?: boolean | null; isCedea?: boolean | null; branchKind?: string | null };

/** En qué bloque va un renglón del reporte (sin dato = CEDIS). */
export function salesBlockOf(row: BlockRow): SalesBlockKind {
  return row.isOnlineStore === true || row.branchKind === 'online' ? 'online' : branchKindOf(row);
}

/** "3 sucursales" / "1 tienda": cómo se cuentan los renglones de un bloque. */
export function salesBlockCount(kind: SalesBlockKind, count: number): string {
  const unit = kind === 'online' ? (count === 1 ? 'tienda' : 'tiendas') : count === 1 ? 'sucursal' : 'sucursales';
  return `${count.toLocaleString('es-MX')} ${unit}`;
}

export interface SalesBlock<T> {
  kind: SalesBlockKind;
  label: string;
  description: string;
  branches: T[];
}

/**
 * Parte los renglones en sus bloques: CEDIS, CEDEAS y al final la tienda en línea. Un bloque sin
 * renglones no aparece y dentro de cada bloque se conserva el orden recibido.
 */
export function groupBranchesByBlock<T extends BlockRow>(rows: readonly T[]): SalesBlock<T>[] {
  return SALES_BLOCK_ORDER.map((kind) => ({
    kind,
    label: SALES_BLOCK_LABEL[kind],
    description: SALES_BLOCK_DESCRIPTION[kind],
    branches: rows.filter((row) => salesBlockOf(row) === kind),
  })).filter((block) => block.branches.length > 0);
}

/**
 * Cómo vino el reporte. El API anterior no lo dice y siempre repartía los pedidos dentro de cada
 * sucursal: sin dato se toma así, para no describir una tienda que la respuesta no trae.
 */
export function servedOnlineAs(response?: { onlineAs?: string | null } | null): OnlineAs {
  return response?.onlineAs === 'store' ? 'store' : 'branch';
}
