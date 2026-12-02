// Calendario de asistencia del mes (pestaña Asistencia del expediente): ayudas PURAS.
//
// El servidor decide qué es cada día (a tiempo, retardo, falta, descanso…): aquí solo
// se acomoda el mes en semanas y se arman los textos que lee la persona.

import type {
  AttendanceCalendarDay,
  AttendanceCalendarNoneReason,
  AttendanceCalendarStatus,
} from '@/types/hr';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Índice = día ISO − 1 (1 = lunes … 7 = domingo). */
const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

const capitalize = (text: string): string =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

/** 'YYYY-MM-DD' → 'YYYY-MM'. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Mueve un mes 'YYYY-MM' hacia adelante o hacia atrás. */
export function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const total = year * 12 + (monthNumber - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = total - nextYear * 12 + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
}

/** '2026-12' → 'Diciembre 2026'. */
export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const name = MONTHS[monthNumber - 1];
  return name ? `${capitalize(name)} ${year}` : month;
}

/** Día ISO (1 = lunes … 7 = domingo) de una fecha 'YYYY-MM-DD'. */
function isoWeekdayOf(date: string): number {
  const [year, monthNumber, day] = date.split('-').map(Number);
  // Date.UTC: la fecha ya es un día de calendario, no un instante.
  const weekday = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** '2026-12-01' → 'Martes 1 de diciembre de 2026'. */
export function longDayLabel(date: string): string {
  const [year, monthNumber, day] = date.split('-').map(Number);
  const month = MONTHS[monthNumber - 1];
  if (!year || !month || !day) return date;
  return `${capitalize(WEEKDAYS[isoWeekdayOf(date) - 1])} ${day} de ${month} de ${year}`;
}

/** '2026-12-01' → '1 de diciembre de 2026' (para los avisos). */
export function plainDayLabel(date: string): string {
  const [year, monthNumber, day] = date.split('-').map(Number);
  const month = MONTHS[monthNumber - 1];
  if (!year || !month || !day) return date;
  return `${day} de ${month} de ${year}`;
}

/**
 * Los días del mes acomodados en semanas de lunes a domingo; los huecos de la
 * primera y de la última semana van en null.
 */
export function calendarWeeks<T extends { isoWeekday: number }>(days: T[]): (T | null)[][] {
  if (days.length === 0) return [];
  const cells: (T | null)[] = [
    ...Array.from({ length: days[0].isoWeekday - 1 }, () => null),
    ...days,
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// ---------------------------------------------------------------------------
// Qué se lee en cada día
// ---------------------------------------------------------------------------

/** Familia visual del día (color + icono). */
export type CalendarTone =
  | 'ok'
  | 'late'
  | 'absent'
  | 'open'
  | 'vacation'
  | 'holiday'
  | 'rest'
  | 'pending'
  | 'empty';

export const CALENDAR_STATUS_LABELS: Record<AttendanceCalendarStatus, string> = {
  on_time: 'A tiempo',
  late: 'Retardo',
  absent: 'Falta',
  incomplete: 'Incompleto',
  in_progress: 'En curso',
  // Checó, pero no tiene horario contra el cual decir si llegó a tiempo.
  no_schedule: 'Asistió',
  pending: 'Sin checar',
  vacation: 'Vacaciones',
  holiday: 'Festivo',
  rest: 'Descanso',
  none: '',
};

export const CALENDAR_STATUS_TONES: Record<AttendanceCalendarStatus, CalendarTone> = {
  on_time: 'ok',
  no_schedule: 'ok',
  late: 'late',
  absent: 'absent',
  incomplete: 'open',
  in_progress: 'open',
  pending: 'pending',
  vacation: 'vacation',
  holiday: 'holiday',
  rest: 'rest',
  none: 'empty',
};

/** Texto corto del día en la cuadrícula: 'Retardo 15 min', 'Falta', 'Descanso'… */
export function dayCellLabel(day: AttendanceCalendarDay): string {
  if (day.status === 'late' && day.lateMinutes) return `Retardo ${day.lateMinutes} min`;
  return CALENDAR_STATUS_LABELS[day.status] ?? '';
}

/**
 * Las horas del día en la cuadrícula: '09:00 – 18:41'; 'Entró 09:00' si falta la
 * salida, 'Salió 18:41' si falta la entrada, o cuántas checadas hubo si no hay
 * ninguna de las dos. '' sin checadas.
 */
export function dayTimesLabel(day: AttendanceCalendarDay): string {
  if (day.eventsCount === 0) return '';
  if (day.checkInTime && day.checkOutTime) return `${day.checkInTime} – ${day.checkOutTime}`;
  if (day.checkInTime) return `Entró ${day.checkInTime}`;
  if (day.checkOutTime) return `Salió ${day.checkOutTime}`;
  return day.eventsCount === 1 ? '1 checada' : `${day.eventsCount} checadas`;
}

/** Lo que lee un lector de pantalla al llegar al día. */
export function dayAriaLabel(day: AttendanceCalendarDay): string {
  const parts = [longDayLabel(day.date)];
  const label = dayCellLabel(day);
  if (label) parts.push(label);
  if (day.holidayName && day.status !== 'holiday') parts.push(`Festivo: ${day.holidayName}`);
  if (day.checkInTime) parts.push(`entrada ${day.checkInTime}`);
  if (day.checkOutTime) parts.push(`salida ${day.checkOutTime}`);
  return parts.join(', ');
}

const NONE_REASON_TEXT: Record<AttendanceCalendarNoneReason, string> = {
  future: 'Este día todavía no llega.',
  not_employed: 'Fuera de su relación laboral: es anterior a su ingreso o posterior a su baja.',
  before_tracking:
    'Es anterior a su primera checada en el sistema, así que no se cuenta como falta.',
  after_tracking:
    'El expediente ya no está activo y este día es posterior a su última checada: no se cuenta como falta.',
  no_schedule:
    'Sin checadas. No tiene horario asignado, así que no se puede saber si le tocaba trabajar.',
};

/** Las frases que explican el día en el panel de detalle (de lo más importante a lo menos). */
export function dayNotes(day: AttendanceCalendarDay): string[] {
  const notes: string[] = [];
  const worked = day.eventsCount > 0;

  switch (day.status) {
    case 'absent':
      notes.push('Le tocaba trabajar y no registró ninguna checada.');
      break;
    case 'pending':
      notes.push('Hoy le toca trabajar y todavía no registra ninguna checada.');
      break;
    case 'incomplete':
      notes.push(
        day.checkInTime
          ? 'El día quedó sin cerrar: falta registrar la salida.'
          : 'El día quedó incompleto: falta registrar la entrada.',
      );
      break;
    case 'in_progress':
      notes.push('Su día va en curso: todavía no registra la salida.');
      break;
    case 'no_schedule':
      notes.push('No tiene horario asignado: no se puede saber si llegó a tiempo.');
      break;
    case 'rest':
      notes.push('Día de descanso según su horario.');
      break;
    case 'none':
      if (day.noneReason) notes.push(NONE_REASON_TEXT[day.noneReason]);
      break;
    default:
      break;
  }

  if (day.holidayName) {
    notes.push(
      worked ? `Trabajó en día festivo: ${day.holidayName}.` : `Día festivo: ${day.holidayName}.`,
    );
  }
  if (day.onVacation) {
    const folio = day.vacationRequestNumber ? ` (${day.vacationRequestNumber})` : '';
    notes.push(
      worked
        ? `Tenía vacaciones aprobadas${folio} y registró checadas.`
        : `Vacaciones aprobadas${folio}.`,
    );
  }
  if (worked && day.workDay === false) {
    notes.push('En su horario este día es de descanso.');
  }
  return notes;
}

export interface DayDeviation {
  label: string;
  value: string;
}

/** Lo que se salió del horario ese día (solo lo que sí pasó). */
export function dayDeviations(day: AttendanceCalendarDay): DayDeviation[] {
  const items: DayDeviation[] = [];
  if (day.lateMinutes) items.push({ label: 'Retardo', value: `${day.lateMinutes} min` });
  if (day.breakExcessMinutes) {
    items.push({ label: 'Comida excedida', value: `${day.breakExcessMinutes} min` });
  }
  if (day.earlyLeaveMinutes) {
    items.push({ label: 'Salida anticipada', value: `${day.earlyLeaveMinutes} min` });
  }
  return items;
}

/** 9.68 → '9 h 41 min' · 8 → '8 h' · 0.5 → '30 min'. '—' sin dato. */
export function hoursLabel(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return '—';
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** 'Horario del día: 09:00 a 14:00, sin comida' ('' si ese día no aplica horario). */
export function dayScheduleLabel(day: AttendanceCalendarDay): string {
  if (!day.expectedCheckIn || !day.expectedCheckOut) return '';
  const lunch =
    day.scheduleBreakMinutes === null
      ? ''
      : day.scheduleBreakMinutes > 0
        ? `, comida de ${day.scheduleBreakMinutes} min`
        : ', sin comida';
  return `${day.expectedCheckIn} a ${day.expectedCheckOut}${lunch}`;
}
