// periods-since.ts — Selectores de periodo del panel del distribuidor: solo desde
// el periodo en que la persona arrancó (lógica PURA).
//
// Sistemas (Diego, 8-dic-2026): «que el distribuidor solo vea el periodo desde el
// que él arrancó; si el ID 2028747 se registró el 08 de diciembre, solo vea del
// periodo diciembre 2026 en adelante». Antes los selectores de Inicio, Comisiones,
// Ventas y Mi red listaban los 51 periodos de la tabla aunque la cuenta fuera de ayer.
//
// El día de arranque lo manda el API en el perfil (`periodsFrom`, YYYY-MM-DD): su
// fecha de registro o, si tiene puntos o una comisión en un periodo anterior, el
// inicio de ese periodo. Aquí no se calcula ninguna fecha de negocio: se comparan
// las fechas de fin que trae GET /mlm/periods.

/** Fila de GET /mlm/periods (camel o snake según el endpoint). */
type PeriodLike = Record<string, unknown>;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `2026-12-31` de `2026-12-31` o `2026-12-31T00:00:00.000Z`; '' si no es una fecha. */
function dayOf(value: unknown): string {
  if (typeof value !== 'string') return '';
  const day = value.slice(0, 10);
  return DAY_RE.test(day) ? day : '';
}

/**
 * Deja los periodos que terminan el día `from` o después (el periodo en que cae
 * `from` y los siguientes), en el mismo orden en que llegaron.
 *
 * No esconde nada cuando no hay con qué decidir: sin `from` (el perfil aún no
 * carga o el API es anterior al cambio) devuelve la lista completa, y un periodo
 * sin fecha de fin se queda. Si el filtro dejara la lista vacía (fecha de arranque
 * posterior a todos los periodos) también devuelve la lista completa: el selector
 * nunca se queda sin opciones.
 */
export function periodsSince<T extends PeriodLike>(periods: T[], from: string | null | undefined): T[] {
  const start = dayOf(from);
  if (!start) return periods;
  const kept = periods.filter((p) => {
    const end = dayOf(p.endDate ?? p.end_date);
    return !end || end >= start;
  });
  return kept.length > 0 ? kept : periods;
}
