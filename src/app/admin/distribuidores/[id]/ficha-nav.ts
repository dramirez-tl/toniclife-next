// Navegación de la ficha del distribuidor (sin React): una sola definición de
// las pestañas para la ficha (/admin/distribuidores/[id], contenido por `?tab=`)
// y para la página de su red (/admin/distribuidores/[id]/red), que muestran el
// mismo encabezado y la misma barra. Así «Red» se siente como una pestaña más
// aunque sea otra ruta (sus filtros viven en la URL con su propio `tab`).

export const STATEMENT_TAB = 'estado-cuenta';
export const NETWORK_TAB = 'red';

/** Pestañas cuyo contenido vive dentro de la ficha. */
export const IN_PAGE_TABS = ['perfil', 'datos-pago', STATEMENT_TAB] as const;
export type InPageTab = (typeof IN_PAGE_TABS)[number];
export type FichaTab = InPageTab | typeof NETWORK_TAB;

export interface FichaNavItem {
  key: FichaTab;
  label: string;
  href: string;
  /** Texto de ayuda al pasar el cursor. */
  title?: string;
}

export function fichaBasePath(customerId: string): string {
  return `/admin/distribuidores/${encodeURIComponent(customerId)}`;
}

/** Enlace de cada pestaña: «Perfil» es la ficha sin parámetros y «Red» su propia ruta. */
export function fichaTabHref(customerId: string, tab: FichaTab): string {
  const base = fichaBasePath(customerId);
  if (tab === NETWORK_TAB) return `${base}/red`;
  return tab === 'perfil' ? base : `${base}?tab=${tab}`;
}

/**
 * Pestaña que pide la URL de la ficha (`?tab=`). Lo desconocido cae en Perfil;
 * «Estado de cuenta» también cuando no se tiene el permiso de Tesorería (para
 * esa persona la pestaña no existe, ni con el enlace directo).
 */
export function resolveInPageTab(raw: string | null | undefined, canSeeStatement: boolean): InPageTab {
  const requested = (IN_PAGE_TABS as readonly string[]).includes(raw ?? '') ? (raw as InPageTab) : 'perfil';
  return requested === STATEMENT_TAB && !canSeeStatement ? 'perfil' : requested;
}

/** Las pestañas en su orden; «Estado de cuenta» solo con el permiso de Tesorería. */
export function fichaNavItems(customerId: string, canSeeStatement: boolean): FichaNavItem[] {
  const items: FichaNavItem[] = [
    { key: 'perfil', label: 'Perfil', href: fichaTabHref(customerId, 'perfil') },
    { key: 'datos-pago', label: 'Datos de pago', href: fichaTabHref(customerId, 'datos-pago') },
  ];
  if (canSeeStatement) {
    items.push({
      key: STATEMENT_TAB,
      label: 'Estado de cuenta',
      href: fichaTabHref(customerId, STATEMENT_TAB),
      title: 'Lo ganado, lo pagado y lo que falta por pagar',
    });
  }
  items.push({
    key: NETWORK_TAB,
    label: 'Red',
    href: fichaTabHref(customerId, NETWORK_TAB),
    title: 'La red tal como la ve el distribuidor en su panel',
  });
  return items;
}

interface ClickLike {
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

/** Clic que debe resolver el navegador (otra pestaña, otra ventana, descarga): no se intercepta. */
export function isModifiedClick(event: ClickLike): boolean {
  return (event.button ?? 0) !== 0 || Boolean(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

export type FichaNavAction = 'browser' | 'stay' | 'in-page' | 'navigate';

/**
 * Qué hacer con un clic en una pestaña:
 *  - `browser`: clic con tecla o botón medio; lo resuelve el enlace (abrir aparte).
 *  - `stay`: ya es la pestaña abierta; no se navega (no se pierden los filtros de la red).
 *  - `in-page`: pestaña de la ficha estando en la ficha; cambia sin recargar.
 *  - `navigate`: cambia de ruta (ficha ⇄ red) con el enlace.
 */
export function fichaNavAction(
  event: ClickLike,
  target: FichaTab,
  active: FichaTab,
  canSwitchInPage: boolean,
): FichaNavAction {
  if (isModifiedClick(event)) return 'browser';
  if (target === active) return 'stay';
  if (target !== NETWORK_TAB && canSwitchInPage) return 'in-page';
  return 'navigate';
}
