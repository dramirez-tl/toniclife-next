// Barras del día en el detalle del calendario del expediente: ayudas PURAS.
//
// Pedido de Sistemas (10-dic-2026): que el detalle del día enseñe con barras
// cuánto debía trabajar la persona y cuánto cumplió, cuánto fue de comida,
// cuánto se pasó y qué cubrió el permiso que se le dio.
//
// Todo sale de lo que el servidor ya manda en el día (horario de ESE día,
// horas trabajadas, minutos de comida y lo que el permiso dejó sin contar):
// aquí solo se reparte en tramos para pintarlo. No se recalcula ninguna regla.
//
// De la misma cuenta sale el semáforo del día en la cuadrícula (21-dic-2026):
// el color de un día trabajado es cuánto de su jornada cubrió.

import type { AttendanceCalendarDay } from '@/types/hr';

// ---------------------------------------------------------------------------
// Jornada: lo que debía trabajar contra lo que trabajó
// ---------------------------------------------------------------------------

/**
 * - worked: lo trabajado que cabe en su jornada.
 * - extra: lo trabajado de más.
 * - permit: lo que le faltó y cubre un permiso de horario.
 * - missing: lo que le faltó sin permiso (día ya cerrado).
 * - pending: lo que falta por registrar (el día sigue sin su salida).
 */
export type WorkSegmentKind = 'worked' | 'extra' | 'permit' | 'missing' | 'pending';

export interface ProgressSegment<K extends string> {
  kind: K;
  minutes: number;
  /** Ancho en la barra, 0 a 100. */
  percent: number;
}

export interface DayWorkProgress {
  /** Minutos que debía trabajar: su horario de ese día menos la comida. */
  requiredMinutes: number;
  workedMinutes: number;
  extraMinutes: number;
  permitMinutes: number;
  missingMinutes: number;
  pendingMinutes: number;
  /** true = el día sigue sin su salida: lo trabajado son solo los tramos ya cerrados. */
  open: boolean;
  /** Avance contra la jornada (puede pasar de 100). */
  percent: number;
  segments: ProgressSegment<WorkSegmentKind>[];
}

/** 'HH:MM' → minutos del día; null si no es una hora. */
function clockMinutes(time: string | null | undefined): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
}

/**
 * Minutos que le tocaba trabajar ese día: de su entrada a su salida, menos la
 * comida del horario. null si ese día no tiene horario (descanso, sin horario).
 */
export function scheduledWorkMinutes(day: AttendanceCalendarDay): number | null {
  const start = clockMinutes(day.expectedCheckIn);
  const end = clockMinutes(day.expectedCheckOut);
  if (start === null || end === null) return null;
  // Un turno que cruza la medianoche termina "antes" de empezar.
  const span = end > start ? end - start : end + 24 * 60 - start;
  const required = span - Math.max(0, day.scheduleBreakMinutes ?? 0);
  return required > 0 ? required : null;
}

/** Minutos que el permiso de ese día dejó sin contar (retardo, tiempo fuera y salida anticipada). */
export function waivedMinutes(day: AttendanceCalendarDay): number {
  const leave = day.leave;
  if (!leave) return 0;
  return (
    Math.max(0, leave.waivedLateMinutes ?? 0) +
    Math.max(0, leave.waivedBreakExcessMinutes ?? 0) +
    Math.max(0, leave.waivedEarlyLeaveMinutes ?? 0)
  );
}

function toSegments<K extends string>(
  parts: readonly { kind: K; minutes: number }[],
): ProgressSegment<K>[] {
  const total = parts.reduce((sum, part) => sum + part.minutes, 0);
  if (total <= 0) return [];
  return parts
    .filter((part) => part.minutes > 0)
    .map((part) => ({ ...part, percent: (part.minutes / total) * 100 }));
}

/**
 * La jornada del día repartida en tramos. null cuando no hay contra qué medir:
 * sin checadas, sin horario ese día o sin ningún tramo de trabajo cerrado.
 */
export function dayWorkProgress(day: AttendanceCalendarDay): DayWorkProgress | null {
  if (day.eventsCount === 0 || day.hoursWorked === null || !Number.isFinite(day.hoursWorked)) {
    return null;
  }
  const requiredMinutes = scheduledWorkMinutes(day);
  if (requiredMinutes === null) return null;

  const workedMinutes = Math.max(0, Math.round(day.hoursWorked * 60));
  // Sin salida el día no está cerrado: lo que falta no es una falta, es lo que no se ha registrado.
  const open = day.openShift || !day.checkOutTime;
  const shortfall = Math.max(0, requiredMinutes - workedMinutes);
  const extraMinutes = Math.max(0, workedMinutes - requiredMinutes);
  const permitMinutes = open ? 0 : Math.min(shortfall, waivedMinutes(day));
  const missingMinutes = open ? 0 : shortfall - permitMinutes;
  const pendingMinutes = open ? shortfall : 0;

  return {
    requiredMinutes,
    workedMinutes,
    extraMinutes,
    permitMinutes,
    missingMinutes,
    pendingMinutes,
    open,
    percent: Math.round((workedMinutes / requiredMinutes) * 100),
    segments: toSegments<WorkSegmentKind>([
      { kind: 'worked', minutes: Math.min(workedMinutes, requiredMinutes) },
      { kind: 'extra', minutes: extraMinutes },
      { kind: 'permit', minutes: permitMinutes },
      { kind: 'missing', minutes: missingMinutes },
      { kind: 'pending', minutes: pendingMinutes },
    ]),
  };
}

// ---------------------------------------------------------------------------
// Semáforo del día: cuánto de su jornada cubrió
// ---------------------------------------------------------------------------
//
// Pedido de Sistemas (21-dic-2026): que el color del día en el calendario salga
// del porcentaje de la jornada trabajada y no de la hora de llegada, porque un
// retardo se repone acortando la comida o saliendo más tarde.
//
// Es la misma cuenta de la barra «Jornada»: lo trabajado contra lo que le tocaba
// ese día, y lo que cubre un permiso de horario cuenta como cubierto. El retardo
// lo sigue diciendo el servidor y se sigue contando: aquí solo se decide el color.

/**
 * Cortes del semáforo, en % de la jornada cubierta. Son la regla de negocio:
 * para moverlos basta cambiarlos aquí (la leyenda y los textos los leen).
 *
 * Verde desde 95 y no desde 100 porque el horario ya tolera unos minutos en la
 * entrada y en la comida: una persona puntual cierra sus días entre 95 y 98 %.
 */
export const FULFILLMENT_CUTS = { full: 95, partial: 80 } as const;

/** full = verde · partial = amarillo · short = rojo. */
export type DayFulfillmentLevel = 'full' | 'partial' | 'short';

export interface DayFulfillment {
  level: DayFulfillmentLevel;
  /** % de la jornada cubierta: lo trabajado más lo que cubre un permiso (puede pasar de 100). */
  percent: number;
  requiredMinutes: number;
  workedMinutes: number;
  /** Lo que le faltó y cubre un permiso de horario. */
  permitMinutes: number;
  /** Lo que le faltó sin permiso. */
  missingMinutes: number;
  /** true = llegó con retardo (se sigue contando aunque el día salga en verde). */
  late: boolean;
  /** Minutos de retardo que sí cuentan; 0 si llegó a tiempo. */
  lateMinutes: number;
  /**
   * true = su horario lleva comida y ese día no registró ninguna: todo el tiempo
   * entre su entrada y su salida cuenta como trabajado.
   */
  lunchNotRegistered: boolean;
  /**
   * true = salió a comer y no registró su regreso: lo que trabajó después de esa
   * salida no está en sus horas (falta una checada, no necesariamente trabajo).
   */
  lunchReturnMissing: boolean;
}

/** En qué color cae un porcentaje de jornada cubierta. */
export function fulfillmentLevel(percent: number): DayFulfillmentLevel {
  if (percent >= FULFILLMENT_CUTS.full) return 'full';
  return percent >= FULFILLMENT_CUTS.partial ? 'partial' : 'short';
}

/** Permiso «jornada continua: sin comida para salir antes» (mismo código que en leaves.ts). */
const CONTINUOUS_SHIFT_LEAVE = 'continuous_shift';

/**
 * ¿Se le contó como trabajado todo el tiempo entre su entrada y su salida, aunque
 * su horario lleva comida? Pasa cuando no registra la salida a comer. (Si la
 * comida la registró cerrando y abriendo el día, sus horas ya no la incluyen.)
 */
function lunchCountedAsWork(day: AttendanceCalendarDay, workedMinutes: number): boolean {
  if ((day.scheduleBreakMinutes ?? 0) <= 0 || day.breakMinutes !== null) return false;
  // Con ese permiso lo esperado es justo no salir a comer: no hay nada que avisar.
  if (day.leave?.type === CONTINUOUS_SHIFT_LEAVE) return false;
  const start = clockMinutes(day.checkInTime);
  const end = clockMinutes(day.checkOutTime);
  if (start === null || end === null) return false;
  const span = end > start ? end - start : end + 24 * 60 - start;
  // Las horas llegan redondeadas y las checadas sin segundos: un par de minutos de margen.
  return workedMinutes >= span - 2;
}

/**
 * El semáforo de un día trabajado y ya cerrado. null cuando no hay qué medir:
 * falta, descanso, vacaciones, día sin cerrar o sin horario ese día (esos días
 * conservan el color de su estado).
 */
export function dayFulfillment(day: AttendanceCalendarDay): DayFulfillment | null {
  // Solo los días que el servidor ya calificó como trabajados contra un horario.
  if (day.status !== 'on_time' && day.status !== 'late') return null;
  const progress = dayWorkProgress(day);
  if (!progress || progress.open) return null;

  // Se redondea igual que el número que se enseña: el color nunca contradice al porcentaje.
  const percent = Math.round(
    ((progress.workedMinutes + progress.permitMinutes) / progress.requiredMinutes) * 100,
  );
  const late = day.status === 'late';
  return {
    level: fulfillmentLevel(percent),
    percent,
    requiredMinutes: progress.requiredMinutes,
    workedMinutes: progress.workedMinutes,
    permitMinutes: progress.permitMinutes,
    missingMinutes: progress.missingMinutes,
    late,
    lateMinutes: late ? Math.max(0, day.lateMinutes ?? 0) : 0,
    lunchNotRegistered: lunchCountedAsWork(day, progress.workedMinutes),
    lunchReturnMissing: day.breakMinutes === null && !!day.breakOutTime && !day.breakInTime,
  };
}

export interface MonthFulfillment {
  /** Días medidos: trabajados contra un horario y ya cerrados. */
  days: number;
  full: number;
  partial: number;
  short: number;
  /** % de la jornada cubierta en esos días, todos juntos; null sin días medidos. */
  percent: number | null;
  /** Color del mes; null sin días medidos. */
  level: DayFulfillmentLevel | null;
}

/** El semáforo del mes: cuántos días cayeron en cada color y cuánto cubrió en total. */
export function monthFulfillment(days: readonly AttendanceCalendarDay[]): MonthFulfillment {
  const month = { days: 0, full: 0, partial: 0, short: 0 };
  let covered = 0;
  let required = 0;
  for (const day of days) {
    const fulfillment = dayFulfillment(day);
    if (!fulfillment) continue;
    month.days += 1;
    month[fulfillment.level] += 1;
    covered += fulfillment.workedMinutes + fulfillment.permitMinutes;
    required += fulfillment.requiredMinutes;
  }
  const percent = required > 0 ? Math.round((covered / required) * 100) : null;
  return { ...month, percent, level: percent === null ? null : fulfillmentLevel(percent) };
}

// ---------------------------------------------------------------------------
// Comida: lo que tiene de comida contra lo que tomó
// ---------------------------------------------------------------------------

/**
 * - taken: lo que tomó dentro de su tiempo de comida.
 * - tolerated: lo que se pasó y no cuenta (tolerancia del horario).
 * - waived: lo que se pasó y perdonó un permiso.
 * - counted: lo que se pasó y sí cuenta como comida excedida.
 * - unused: lo que le sobró de su tiempo de comida.
 */
export type LunchSegmentKind = 'taken' | 'tolerated' | 'waived' | 'counted' | 'unused';

export interface DayLunchProgress {
  /** Minutos de comida de su horario ese día. */
  allowedMinutes: number;
  /** Minutos que tomó (suma de todas sus salidas a comer ya cerradas). */
  takenMinutes: number;
  /** false = no hay ninguna comida cerrada ese día. */
  registered: boolean;
  /** true = salió a comer y no ha registrado su regreso. */
  unfinished: boolean;
  unusedMinutes: number;
  /** Lo que se pasó de su tiempo de comida, antes de tolerancia y permisos. */
  overMinutes: number;
  overWaivedMinutes: number;
  overCountedMinutes: number;
  overToleratedMinutes: number;
  segments: ProgressSegment<LunchSegmentKind>[];
}

/**
 * La comida del día repartida en tramos. null si ese día no tiene horario o si
 * su horario no lleva comida y tampoco registró ninguna.
 */
export function dayLunchProgress(day: AttendanceCalendarDay): DayLunchProgress | null {
  if (day.eventsCount === 0 || day.scheduleBreakMinutes === null) return null;
  const allowedMinutes = Math.max(0, day.scheduleBreakMinutes);
  const registered = day.breakMinutes !== null;
  const takenMinutes = Math.max(0, day.breakMinutes ?? 0);
  if (allowedMinutes === 0 && takenMinutes === 0) return null;

  const overMinutes = Math.max(0, takenMinutes - allowedMinutes);
  // El servidor ya dijo cuánto perdonó el permiso y cuánto sí cuenta; el resto es tolerancia.
  const overWaivedMinutes = Math.min(
    overMinutes,
    Math.max(0, day.leave?.waivedBreakExcessMinutes ?? 0),
  );
  const overCountedMinutes = Math.min(
    overMinutes - overWaivedMinutes,
    Math.max(0, day.breakExcessMinutes ?? 0),
  );
  const overToleratedMinutes = overMinutes - overWaivedMinutes - overCountedMinutes;
  const unusedMinutes = Math.max(0, allowedMinutes - takenMinutes);

  return {
    allowedMinutes,
    takenMinutes,
    registered,
    unfinished: !registered && Boolean(day.breakOutTime) && !day.breakInTime,
    unusedMinutes,
    overMinutes,
    overWaivedMinutes,
    overCountedMinutes,
    overToleratedMinutes,
    segments: toSegments<LunchSegmentKind>([
      { kind: 'taken', minutes: Math.min(takenMinutes, allowedMinutes) },
      { kind: 'tolerated', minutes: overToleratedMinutes },
      { kind: 'waived', minutes: overWaivedMinutes },
      { kind: 'counted', minutes: overCountedMinutes },
      { kind: 'unused', minutes: unusedMinutes },
    ]),
  };
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

/** 537 → '8 h 57 min' · 480 → '8 h' · 47 → '47 min' · 0 → '0 min'. */
export function minutesLabel(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * La comida se lee siempre en minutos ('60 min', no '1 h'), igual que en el
 * horario («comida de 60 min») y en el resto de la pantalla.
 */
export function lunchMinutesLabel(minutes: number): string {
  return `${Math.max(0, Math.round(minutes))} min`;
}

export interface ProgressLegendItem<K extends string> {
  kind: K;
  label: string;
  value: string;
}

/** Qué dice cada tramo de la jornada, en el orden en que va en la barra. */
export function workLegend(progress: DayWorkProgress): ProgressLegendItem<WorkSegmentKind>[] {
  // Sin salida, lo trabajado son solo los tramos ya cerrados: es lo registrado, no lo que lleva.
  const workedLabel = progress.open
    ? 'Registrado'
    : progress.workedMinutes >= progress.requiredMinutes
      ? 'Jornada completa'
      : 'Trabajó';
  const labels: Record<WorkSegmentKind, string> = {
    worked: workedLabel,
    extra: 'De más',
    permit: 'Con permiso',
    missing: 'Le faltó',
    pending: 'Sin registrar',
  };
  return progress.segments.map((segment) => ({
    kind: segment.kind,
    label: labels[segment.kind],
    value: minutesLabel(segment.minutes),
  }));
}

/** La jornada en una frase (también es lo que lee un lector de pantalla). */
export function workHeadline(progress: DayWorkProgress): string {
  if (progress.open) return 'Día sin cerrar';
  if (progress.extraMinutes > 0) return `${minutesLabel(progress.extraMinutes)} de más`;
  if (progress.missingMinutes > 0) {
    return progress.permitMinutes > 0
      ? `Le faltaron ${minutesLabel(progress.missingMinutes)} fuera del permiso`
      : `Le faltaron ${minutesLabel(progress.missingMinutes)}`;
  }
  return progress.permitMinutes > 0 ? 'Completa con su permiso' : 'Jornada completa';
}

/** Qué dice cada tramo de la comida (lo que sobró no lleva leyenda: lo dice la frase). */
export function lunchLegend(progress: DayLunchProgress): ProgressLegendItem<LunchSegmentKind>[] {
  const labels: Record<LunchSegmentKind, string> = {
    taken: 'Tomó',
    tolerated: 'Se pasó, dentro de la tolerancia',
    waived: 'Se pasó, con permiso',
    counted: 'Se pasó',
    unused: 'Le sobró',
  };
  // Solo hace falta explicar la barra cuando se pasó: ahí hay más de un color.
  if (progress.overMinutes === 0) return [];
  return progress.segments
    .filter((segment) => segment.kind !== 'unused')
    .map((segment) => ({
      kind: segment.kind,
      label: labels[segment.kind],
      value: lunchMinutesLabel(segment.minutes),
    }));
}

/** La comida en una frase. */
export function lunchHeadline(progress: DayLunchProgress): string {
  if (progress.unfinished) return 'Salió a comer y no ha registrado su regreso';
  if (!progress.registered) return 'No registró comida';
  if (progress.allowedMinutes === 0) return 'Su horario de ese día no lleva comida';
  if (progress.overMinutes > 0) return `Se pasó ${lunchMinutesLabel(progress.overMinutes)}`;
  if (progress.unusedMinutes > 0) {
    return `Le sobraron ${lunchMinutesLabel(progress.unusedMinutes)}`;
  }
  return 'Tomó su comida completa';
}

/** Lo que lee un lector de pantalla en lugar de la barra de la jornada. */
export function workAriaLabel(progress: DayWorkProgress): string {
  const parts = [
    `Jornada: ${minutesLabel(progress.workedMinutes)} de ${minutesLabel(progress.requiredMinutes)}`,
    workHeadline(progress),
  ];
  if (progress.permitMinutes > 0) {
    parts.push(`${minutesLabel(progress.permitMinutes)} con permiso`);
  }
  return parts.join('. ');
}

/** Lo que lee un lector de pantalla en lugar de la barra de la comida. */
export function lunchAriaLabel(progress: DayLunchProgress): string {
  return `Comida: ${lunchMinutesLabel(progress.takenMinutes)} de ${lunchMinutesLabel(progress.allowedMinutes)}. ${lunchHeadline(progress)}`;
}
