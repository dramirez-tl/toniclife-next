// pos-releases.ts — Enlace a las versiones publicadas del POS de escritorio (lógica PURA, cubierta por vitest).
//
// Pedido de Sistemas (5-dic-2026): un botón en /admin/sucursales que lleve a la página de versiones del POS
// (instalador y notas de cada versión), visible SOLO para Sistemas, Administrador y Super Administrador.
// El enlace abre un sitio externo: no llama al API ni cambia nada.

/** Página de versiones del POS: el mismo repositorio que usa la actualización automática
 *  (toniclife-electron/package.json → build.publish). Si cambia allá, se cambia aquí. */
export const POS_RELEASES_URL = 'https://github.com/dramirez-tl/toniclife-pos-releases/releases';

/** Códigos de rol que ven el botón. El JWT trae el código de BD (`administrador`); `admin` es su alias
 *  histórico en el front. Los demás roles (Operaciones, Call Center, CEDEAS…) no lo ven. */
export const POS_RELEASES_ROLES = ['super_admin', 'administrador', 'admin', 'sistemas'] as const;

/** ¿Esta sesión ve el botón «Versiones del POS»? */
export function canSeePosReleases(userRoles: readonly string[] | null | undefined): boolean {
  if (!userRoles) return false;
  return userRoles.some((role) => (POS_RELEASES_ROLES as readonly string[]).includes(role));
}
