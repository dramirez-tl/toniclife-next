// Colores e iconos de los calendarios de asistencia: el del expediente
// (AttendanceCalendar) y el general de RRHH › Asistencia (AttendanceOverview).
// Viven en un solo lugar para que los dos calendarios pinten igual cada estado.

import type { ComponentType, SVGProps } from 'react';
import {
  CheckCircleIcon,
  ClockIcon,
  DocumentCheckIcon,
  EllipsisHorizontalCircleIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  FlagIcon,
  MinusCircleIcon,
  MoonIcon,
  SunIcon,
  XCircleIcon,
} from '@heroicons/react/16/solid';
import type { CalendarTone } from '@/lib/attendance/calendar';

export type CalendarToneIcon = ComponentType<SVGProps<SVGSVGElement>>;

/** Color de cada familia: fondo de la celda, texto y la pastilla del detalle. */
export const CALENDAR_TONE_STYLES: Record<
  CalendarTone,
  { cell: string; text: string; pill: string; icon: CalendarToneIcon | null }
> = {
  ok: {
    cell: 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100',
    text: 'text-emerald-700',
    pill: 'bg-emerald-100 text-emerald-800',
    icon: CheckCircleIcon,
  },
  // Semáforo de la jornada en el calendario del expediente (el verde es `ok`):
  // amarillo = casi completa, rojo = corta. El icono no es el del retardo ni el
  // de la falta, para que no se confundan donde solo caben color e icono.
  partial: {
    cell: 'border-amber-200 bg-amber-50 hover:bg-amber-100',
    text: 'text-amber-800',
    pill: 'bg-amber-100 text-amber-900',
    icon: MinusCircleIcon,
  },
  short: {
    cell: 'border-red-200 bg-red-50 hover:bg-red-100',
    text: 'text-red-700',
    pill: 'bg-red-100 text-red-800',
    icon: ExclamationTriangleIcon,
  },
  late: {
    cell: 'border-amber-200 bg-amber-50 hover:bg-amber-100',
    text: 'text-amber-800',
    pill: 'bg-amber-100 text-amber-900',
    icon: ClockIcon,
  },
  absent: {
    cell: 'border-red-200 bg-red-50 hover:bg-red-100',
    text: 'text-red-700',
    pill: 'bg-red-100 text-red-800',
    icon: XCircleIcon,
  },
  open: {
    cell: 'border-sky-200 bg-sky-50 hover:bg-sky-100',
    text: 'text-sky-800',
    pill: 'bg-sky-100 text-sky-900',
    icon: ExclamationCircleIcon,
  },
  vacation: {
    cell: 'border-violet-200 bg-violet-50 hover:bg-violet-100',
    text: 'text-violet-800',
    pill: 'bg-violet-100 text-violet-900',
    icon: SunIcon,
  },
  // Permiso de RRHH: un documento firmado, en un color que no usa ningún otro estado.
  leave: {
    cell: 'border-indigo-200 bg-indigo-50 hover:bg-indigo-100',
    text: 'text-indigo-800',
    pill: 'bg-indigo-100 text-indigo-900',
    icon: DocumentCheckIcon,
  },
  holiday: {
    cell: 'border-slate-300 bg-slate-100 hover:bg-slate-200/70',
    text: 'text-slate-600',
    pill: 'bg-slate-200 text-slate-700',
    icon: FlagIcon,
  },
  rest: {
    cell: 'border-transparent bg-slate-50 hover:bg-slate-100',
    text: 'text-slate-500',
    pill: 'bg-slate-100 text-slate-600',
    icon: MoonIcon,
  },
  pending: {
    cell: 'border-dashed border-amber-300 bg-white hover:bg-amber-50',
    text: 'text-amber-800',
    pill: 'bg-amber-50 text-amber-900',
    icon: EllipsisHorizontalCircleIcon,
  },
  empty: {
    cell: 'border-slate-200 bg-white hover:bg-slate-50',
    text: 'text-muted-foreground',
    pill: 'bg-slate-100 text-slate-600',
    icon: null,
  },
};
