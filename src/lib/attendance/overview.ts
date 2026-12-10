// Calendario GENERAL del mes (pestaña «Calendario» de RRHH › Asistencia): ayudas PURAS.
//
// El servidor ya calificó el mes de cada persona con las mismas reglas del
// calendario del expediente. Aquí solo se arma lo que se lee: las cuentas de cada
// día, quién quedó en cada grupo al elegir un día y el renglón de cada persona.

import type {
  AttendanceCalendarStatus,
  AttendanceMonthOverview,
  AttendanceOverviewCell,
  AttendanceOverviewDay,
  AttendanceOverviewEmployee,
} from '@/types/hr';
import {
  CALENDAR_STATUS_LABELS,
  CALENDAR_STATUS_TONES,
  longDayLabel,
  type CalendarTone,
} from './calendar';

/** Nombre con el que se lee a la persona (sin nombre capturado, su número). */
export function overviewEmployeeName(employee: {
  employeeName: string | null;
  employeeNumber: string;
}): string {
  return employee.employeeName?.trim() || employee.employeeNumber;
}

// ---------------------------------------------------------------------------
// Un día de la cuadrícula
// ---------------------------------------------------------------------------

export interface OverviewDayLine {
  key: 'attended' | 'late' | 'absent' | 'pending' | 'incomplete' | 'vacation' | 'leave';
  tone: CalendarTone;
  count: number;
  /** Ya en singular o plural: 'asistieron', 'retardo', 'faltas'… */
  label: string;
}

const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many);

/**
 * Lo que se lee en un día, de lo más importante a lo menos; solo lo que sí hubo.
 * Los retardos van DENTRO de las asistencias (quien llegó tarde, asistió).
 */
export function overviewDayLines(day: AttendanceOverviewDay): OverviewDayLine[] {
  const { counts } = day;
  const lines: OverviewDayLine[] = [];
  if (counts.attended > 0) {
    lines.push({
      key: 'attended',
      tone: 'ok',
      count: counts.attended,
      label: plural(counts.attended, 'asistió', 'asistieron'),
    });
  }
  if (counts.late > 0) {
    lines.push({
      key: 'late',
      tone: 'late',
      count: counts.late,
      label: plural(counts.late, 'retardo', 'retardos'),
    });
  }
  if (counts.absent > 0) {
    lines.push({
      key: 'absent',
      tone: 'absent',
      count: counts.absent,
      label: plural(counts.absent, 'falta', 'faltas'),
    });
  }
  if (counts.pending > 0) {
    lines.push({ key: 'pending', tone: 'pending', count: counts.pending, label: 'sin checar' });
  }
  if (counts.incomplete > 0) {
    lines.push({
      key: 'incomplete',
      tone: 'open',
      count: counts.incomplete,
      label: plural(counts.incomplete, 'incompleto', 'incompletos'),
    });
  }
  if (counts.vacation > 0) {
    lines.push({
      key: 'vacation',
      tone: 'vacation',
      count: counts.vacation,
      label: 'de vacaciones',
    });
  }
  const leave = counts.leave ?? 0;
  if (leave > 0) {
    lines.push({ key: 'leave', tone: 'leave', count: leave, label: 'con permiso' });
  }
  return lines;
}

/** Lo que lee un lector de pantalla al llegar al día. */
export function overviewDayAriaLabel(day: AttendanceOverviewDay): string {
  const parts = [longDayLabel(day.date)];
  if (day.holidayName) parts.push(`Festivo: ${day.holidayName}`);
  const lines = overviewDayLines(day);
  if (lines.length === 0) parts.push('sin registros');
  for (const line of lines) parts.push(`${line.count} ${line.label}`);
  return parts.join(', ');
}

// ---------------------------------------------------------------------------
// Quién quedó en cada grupo el día elegido
// ---------------------------------------------------------------------------

export type OverviewGroupKey =
  | 'absent'
  | 'late'
  | 'incomplete'
  | 'pending'
  | 'in_progress'
  | 'on_time'
  | 'no_schedule'
  | 'vacation'
  | 'leave';

/** De lo que más urge ver a lo que menos. */
const GROUPS: { status: OverviewGroupKey; one: string; many: string }[] = [
  { status: 'absent', one: 'Falta', many: 'Faltas' },
  { status: 'late', one: 'Retardo', many: 'Retardos' },
  { status: 'incomplete', one: 'Incompleto', many: 'Incompletos' },
  { status: 'pending', one: 'Sin checar todavía', many: 'Sin checar todavía' },
  { status: 'in_progress', one: 'En curso', many: 'En curso' },
  { status: 'on_time', one: 'A tiempo', many: 'A tiempo' },
  { status: 'no_schedule', one: 'Asistió (sin horario)', many: 'Asistieron (sin horario)' },
  { status: 'vacation', one: 'De vacaciones', many: 'De vacaciones' },
  { status: 'leave', one: 'Con permiso', many: 'Con permiso' },
];

export interface OverviewDayPerson {
  employee: AttendanceOverviewEmployee;
  cell: AttendanceOverviewCell;
  /** '09:30 · 20 min', '08:55 – 18:05', 'Entró 09:00'… '' si no hay nada que decir. */
  detail: string;
}

export interface OverviewDayGroup {
  status: OverviewGroupKey;
  tone: CalendarTone;
  label: string;
  people: OverviewDayPerson[];
}

/** Las horas de ese día de esa persona, como se leen en una lista. */
export function overviewCellTimes(cell: AttendanceOverviewCell): string {
  if (cell.checkInTime && cell.checkOutTime) return `${cell.checkInTime} – ${cell.checkOutTime}`;
  if (cell.checkInTime) return `Entró ${cell.checkInTime}`;
  if (cell.checkOutTime) return `Salió ${cell.checkOutTime}`;
  return '';
}

function personDetail(cell: AttendanceOverviewCell): string {
  switch (cell.status) {
    case 'late': {
      const parts = [cell.checkInTime ? `Entró ${cell.checkInTime}` : ''];
      if (cell.lateMinutes) parts.push(`${cell.lateMinutes} min tarde`);
      return parts.filter(Boolean).join(' · ');
    }
    case 'incomplete':
      if (cell.checkInTime) return `Entró ${cell.checkInTime}, sin salida`;
      if (cell.checkOutTime) return `Salió ${cell.checkOutTime}, sin entrada`;
      return 'Sin entrada ni salida';
    case 'on_time':
    case 'no_schedule':
    case 'in_progress':
      return [overviewCellTimes(cell), cell.permit ? 'con permiso' : '']
        .filter(Boolean)
        .join(' · ');
    default:
      return '';
  }
}

/**
 * Las personas del día `date` agrupadas por cómo les fue; sin grupos vacíos.
 * Los retardos van del mayor al menor; lo demás, por nombre (así llega del servidor).
 */
export function overviewDayGroups(
  overview: AttendanceMonthOverview,
  date: string,
): OverviewDayGroup[] {
  const index = overview.days.findIndex((d) => d.date === date);
  if (index < 0) return [];

  const byStatus = new Map<AttendanceCalendarStatus, OverviewDayPerson[]>();
  for (const employee of overview.employees) {
    const cell = employee.days[index];
    if (!cell) continue;
    const person: OverviewDayPerson = { employee, cell, detail: personDetail(cell) };
    const bucket = byStatus.get(cell.status);
    if (bucket) bucket.push(person);
    else byStatus.set(cell.status, [person]);
  }

  const groups: OverviewDayGroup[] = [];
  for (const { status, one, many } of GROUPS) {
    const people = byStatus.get(status);
    if (!people || people.length === 0) continue;
    if (status === 'late') {
      // Orden estable: a igual retardo se conserva el orden por nombre.
      people.sort((a, b) => (b.cell.lateMinutes ?? 0) - (a.cell.lateMinutes ?? 0));
    }
    groups.push({
      status,
      tone: CALENDAR_STATUS_TONES[status],
      label: people.length === 1 ? one : many,
      people,
    });
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Vista por colaborador (un renglón por persona, una columna por día)
// ---------------------------------------------------------------------------

/**
 * La letra de cada estado en el renglón de la persona. El color nunca es el único
 * aviso: la letra dice lo mismo, y el título de la celda lo dice completo.
 */
export const OVERVIEW_CELL_CODES: Record<AttendanceCalendarStatus, string> = {
  on_time: 'A',
  no_schedule: 'A',
  late: 'R',
  absent: 'F',
  incomplete: 'I',
  in_progress: 'C',
  pending: '…',
  vacation: 'V',
  leave: 'P',
  holiday: 'Fe',
  rest: 'D',
  none: '',
};

/** Lo que explica cada letra, en el orden en que se lee un mes. */
export const OVERVIEW_CODE_LEGEND: { code: string; tone: CalendarTone; label: string }[] = [
  { code: 'A', tone: 'ok', label: 'Asistió' },
  { code: 'R', tone: 'late', label: 'Retardo' },
  { code: 'F', tone: 'absent', label: 'Falta' },
  { code: 'I', tone: 'open', label: 'Incompleto' },
  { code: 'C', tone: 'open', label: 'En curso (hoy)' },
  { code: '…', tone: 'pending', label: 'Sin checar (hoy)' },
  { code: 'V', tone: 'vacation', label: 'Vacaciones' },
  { code: 'P', tone: 'leave', label: 'Permiso (día completo)' },
  { code: 'Fe', tone: 'holiday', label: 'Festivo' },
  { code: 'D', tone: 'rest', label: 'Descanso' },
];

/** Texto completo de una celda (título al pasar el cursor): día, estado y horas. */
export function overviewCellTitle(date: string, cell: AttendanceOverviewCell): string {
  const parts = [longDayLabel(date)];
  if (cell.status === 'late' && cell.lateMinutes) {
    parts.push(`Retardo de ${cell.lateMinutes} min`);
  } else if (cell.status === 'none') {
    if (cell.noneReason === 'no_schedule') parts.push('Sin checadas (no tiene horario)');
    else if (cell.noneReason === 'before_tracking') parts.push('Antes de su primera checada');
    else if (cell.noneReason === 'not_employed') parts.push('Fuera de su relación laboral');
    else if (cell.noneReason === 'after_tracking') parts.push('Después de su última checada');
  } else if (cell.status === 'no_schedule') {
    parts.push('Asistió (sin horario)');
  } else {
    const label = CALENDAR_STATUS_LABELS[cell.status];
    if (label) parts.push(label);
  }
  const times = overviewCellTimes(cell);
  if (times) parts.push(times);
  if (cell.permit) parts.push('Con permiso de horario');
  return parts.join(' · ');
}

export type OverviewSort = 'name' | 'absent' | 'late';

export const OVERVIEW_SORT_LABELS: Record<OverviewSort, string> = {
  name: 'Nombre',
  absent: 'Más faltas',
  late: 'Más retardos',
};

export function isOverviewSort(value: string): value is OverviewSort {
  return value === 'name' || value === 'absent' || value === 'late';
}

/**
 * Ordena los renglones sin tocar el arreglo original. Por faltas o por retardos
 * va de más a menos (los retardos desempatan por minutos) y, a igualdad, queda el
 * orden por nombre con que llegan del servidor.
 */
export function sortOverviewEmployees(
  employees: readonly AttendanceOverviewEmployee[],
  sort: OverviewSort,
): AttendanceOverviewEmployee[] {
  const rows = [...employees];
  if (sort === 'absent') {
    rows.sort((a, b) => b.summary.absent - a.summary.absent);
  } else if (sort === 'late') {
    rows.sort(
      (a, b) =>
        b.summary.late - a.summary.late || b.summary.lateMinutes - a.summary.lateMinutes,
    );
  }
  return rows;
}

/** Aviso corto bajo el nombre cuando su renglón no se puede leer como los demás. */
export function overviewEmployeeNote(employee: AttendanceOverviewEmployee): string {
  if (!employee.scheduleActive) return 'Sin horario: no se cuentan retardos ni faltas';
  if (!employee.trackedSince) return 'Aún no tiene checadas';
  return '';
}
