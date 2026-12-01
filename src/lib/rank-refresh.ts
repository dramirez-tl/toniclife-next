// rank-refresh.ts - Cuándo se actualiza el rango del periodo en curso en el panel del distribuidor.
//
// El rango que muestra «Tu rango» es el guardado del periodo (customer_period_stats.rank_id). En un
// periodo abierto solo lo recalcula el estimado del servidor, cada 4 horas en hora del centro de
// México (cron `current-period-estimate` del API: '0 0 2/4 * * *', America/Mexico_City), y queda
// definitivo al cierre. Mientras tanto el panel ya calcula en vivo "con tus números de hoy
// alcanzarías: X": quien cumple sus misiones a media tarde ve su rango anterior hasta la siguiente
// corrida y se asusta (Sistemas, 30-nov-2026). Aquí solo se calcula la hora de esa siguiente
// corrida para decírselo; no se consulta nada.

/** Horas del día (hora del centro de México) en que corre el estimado. */
export const RANK_REFRESH_HOURS = [2, 6, 10, 14, 18, 22] as const;
export const RANK_REFRESH_TIMEZONE = 'America/Mexico_City';

/** Segundos transcurridos del día en la zona indicada. */
function secondsOfDay(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0) || 0;
  return num('hour') * 3600 + num('minute') * 60 + num('second');
}

/** Minuto del día (hora del centro) del cierre automático del periodo: 00:30 del día siguiente a su último día. */
export const PERIOD_CLOSE_MINUTES = 30;

/** Fecha (YYYY-MM-DD) de un instante en la zona indicada. */
function dateIn(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Instante en que empieza la siguiente actualización del rango (siempre después de `now`).
 * A las 17:58 es hoy a las 18:00; a las 18:00 en punto ya es la de las 22:00; después de las 22:00
 * es mañana a las 02:00.
 *
 * Con `periodEndDate` (último día del periodo, YYYY-MM-DD): si la siguiente corrida caería ya fuera
 * del periodo, lo que sigue es su CIERRE (00:30 del día siguiente), que es donde el rango queda
 * definitivo; la corrida de las 02:00 de ese día ya trabaja sobre el periodo nuevo.
 */
export function nextRankRefresh(now: Date = new Date(), periodEndDate?: string | null): Date {
  const elapsed = secondsOfDay(now, RANK_REFRESH_TIMEZONE);
  const nextHour = RANK_REFRESH_HOURS.find((h) => h * 3600 > elapsed);
  const base = Math.floor(now.getTime() / 1000) * 1000;
  const end = (periodEndDate ?? '').slice(0, 10);
  if (nextHour === undefined && end && dateIn(now, RANK_REFRESH_TIMEZONE) === end) {
    return new Date(base + (24 * 3600 + PERIOD_CLOSE_MINUTES * 60 - elapsed) * 1000);
  }
  const target = nextHour !== undefined ? nextHour * 3600 : 24 * 3600 + RANK_REFRESH_HOURS[0] * 3600;
  return new Date(base + (target - elapsed) * 1000);
}

/** Hora de la siguiente actualización en la zona horaria de quien mira el panel ("6:00 p. m."). */
export function formatRankRefreshTime(at: Date, locale: string, timeZone?: string): string {
  return at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) });
}
