'use client';

// Calendario de asistencia del mes (pestaña Asistencia del expediente).
//
// Pedido de Sistemas (2-dic-2026): "un calendario para ver las asistencias,
// faltas y retardos del mes, y que al hacer clic en algún día te muestre el
// detalle". El servidor decide qué es cada día (misma regla que el resumen del
// día de /admin/rrhh/asistencia); aquí solo se pinta.
//
// Cada día lleva color, icono Y texto: el color nunca es el único aviso. Donde
// no cabe el texto en la cuadrícula (teléfono) quedan el color y el icono, y el
// detalle completo aparece al tocar el día.
//
// Los cortes de tamaño son por CONTENEDOR (@container), no por ventana: el
// admin tiene un menú lateral, así que una laptop de 1366 px deja ~1000 px para
// la tarjeta. `@container` mide la tarjeta y `@container/cal` la cuadrícula.
//
// Permisos (pedido de Sistemas, 9-dic-2026): quien administra RRHH da aquí los
// permisos ya autorizados (llegar tarde, salir antes, jornada continua, días
// completos). El servidor los aplica al día; aquí se ven en su recuadro, con lo
// que dejaron de contar, y se pueden cancelar con motivo.
//
// Semáforo (pedido de Sistemas, 21-dic-2026): el color de un día trabajado ya
// no sale de la hora de llegada sino de cuánto de su jornada cubrió (un retardo
// se repone en la comida o saliendo más tarde). Verde, amarillo o rojo según los
// cortes de lib/attendance/day-progress.ts; el retardo queda como un reloj junto
// al icono del día y se sigue contando en los totales del mes.

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  DocumentCheckIcon,
} from '@heroicons/react/16/solid';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { addDays, todayCdmx } from '@/app/admin/rrhh/hr-utils';
import { useEmployeeAttendance, useEmployeeAttendanceCalendar } from '@/hooks/useHR';
import {
  CALENDAR_STATUS_LABELS,
  FULFILLMENT_TONES,
  calendarWeeks,
  dayAriaLabel,
  dayCellTitle,
  dayDeviations,
  dayHeadline,
  dayLateBadge,
  dayNotes,
  dayScheduleLabel,
  dayTimesLabel,
  dayTone,
  dayWaivers,
  hoursLabel,
  leaveSpanLabel,
  longDayLabel,
  monthLabel,
  monthOf,
  plainDayLabel,
  shiftMonth,
  shortDate,
  type CalendarTone,
} from '@/lib/attendance/calendar';
import {
  FULFILLMENT_CUTS,
  dayFulfillment,
  dayLunchProgress,
  dayWorkProgress,
  monthFulfillment,
} from '@/lib/attendance/day-progress';
import { dateInZone, scheduleTimezoneShort, timeInZone } from '@/lib/attendance/timezones';
import { CALENDAR_TONE_STYLES as TONE } from './attendance-tones';
import { DayProgressBars } from './DayProgressBars';
import { CancelLeaveDialog, LeaveDialog, type CancelLeaveTarget } from './LeaveDialog';
import {
  ATTENDANCE_METHOD_LABELS,
  EVENT_TYPE_LABELS,
  EVENT_TYPE_VARIANTS,
  WORK_DAYS,
  type AttendanceCalendarDay,
  type AttendanceEvent,
  type AttendanceMonthCalendar,
} from '@/types/hr';

/**
 * Lo que explica la leyenda, en el orden en que se lee un mes: primero el
 * semáforo de la jornada (con sus cortes), luego la marca del retardo y los
 * demás estados.
 */
const LEGEND: { tone: CalendarTone; label: string }[] = [
  { tone: 'ok', label: `Jornada cumplida (${FULFILLMENT_CUTS.full} % o más)` },
  {
    tone: 'partial',
    label: `Casi cumplida (${FULFILLMENT_CUTS.partial} a ${FULFILLMENT_CUTS.full - 1} %)`,
  },
  { tone: 'short', label: `Jornada corta (menos de ${FULFILLMENT_CUTS.partial} %)` },
  { tone: 'late', label: 'Llegó con retardo' },
  { tone: 'absent', label: 'Falta' },
  { tone: 'open', label: 'Incompleto o en curso' },
  { tone: 'vacation', label: 'Vacaciones' },
  { tone: 'leave', label: 'Permiso' },
  { tone: 'holiday', label: 'Festivo' },
  { tone: 'rest', label: 'Descanso' },
];

interface AttendanceCalendarProps {
  employeeId: string;
  /** Nombre de la persona, para el título del formulario de permisos. */
  employeeName?: string | null;
  /** true = puede dar y cancelar permisos (hr:manage). */
  canManage?: boolean;
}

export function AttendanceCalendar({
  employeeId,
  employeeName = null,
  canManage = false,
}: AttendanceCalendarProps) {
  // Se fija una vez por montaje: es solo el mes con el que abre la pestaña.
  const clientToday = useMemo(() => todayCdmx(), []);
  const [month, setMonth] = useState(() => monthOf(clientToday));
  const [selected, setSelected] = useState<string | null>(clientToday);

  const { data, isError, isFetching, refetch } = useEmployeeAttendanceCalendar(employeeId, month);
  // Mientras llega el mes pedido puede seguir en memoria el anterior: no se pinta.
  const calendar = data && data.month === month ? data : null;
  const today = calendar?.today ?? clientToday;

  const goToMonth = (next: string) => {
    setMonth(next);
    // Al volver al mes en curso se abre el día de hoy; en otro mes, ninguno.
    setSelected(next === monthOf(today) ? today : null);
  };

  const weeks = useMemo(() => calendarWeeks(calendar?.days ?? []), [calendar]);
  const selectedDay = calendar?.days.find((d) => d.date === selected) ?? null;

  // Permisos: el formulario abre sobre el día elegido (o sin día, desde el encabezado).
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveDay, setLeaveDay] = useState<AttendanceCalendarDay | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CancelLeaveTarget | null>(null);
  const openLeave = (day: AttendanceCalendarDay | null) => {
    setLeaveDay(day);
    setLeaveOpen(true);
  };

  const detailRef = useRef<HTMLDivElement>(null);
  const selectDay = (date: string) => {
    setSelected(date);
    // En pantallas angostas el detalle queda DEBAJO del calendario: si no se
    // alcanza a ver, se acerca para que el clic no parezca que no hizo nada.
    requestAnimationFrame(() => {
      const panel = detailRef.current;
      if (!panel) return;
      if (panel.getBoundingClientRect().top > window.innerHeight - 120) {
        panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  };

  return (
    <div className="@container space-y-5">
      {/* Mes y navegación */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9"
            aria-label="Mes anterior"
            onClick={() => goToMonth(shiftMonth(month, -1))}
          >
            <ChevronLeftIcon className="h-4 w-4" />
          </Button>
          <h2
            className="min-w-[10.5rem] text-center text-base font-semibold sm:text-lg"
            aria-live="polite"
          >
            {monthLabel(month)}
          </h2>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9"
            aria-label="Mes siguiente"
            onClick={() => goToMonth(shiftMonth(month, 1))}
          >
            <ChevronRightIcon className="h-4 w-4" />
          </Button>
          {month !== monthOf(today) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-1"
              onClick={() => goToMonth(monthOf(today))}
            >
              Hoy
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Button
              type="button"
              size="sm"
              // Con un día elegido y sin permiso, abre sobre ese día.
              onClick={() => openLeave(selectedDay && !selectedDay.leave ? selectedDay : null)}
            >
              <DocumentCheckIcon className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Dar permiso
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/rrhh/asistencia?employeeId=${employeeId}`}>
              Ver listado completo
            </Link>
          </Button>
        </div>
      </div>

      {isError && !calendar ? (
        <div className="rounded-lg border border-dashed p-8 text-center">
          <p className="text-sm font-medium">No se pudo cargar el calendario de este mes.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          <MonthSummary calendar={calendar} />
          <MonthNotices calendar={calendar} />

          <div className="grid gap-6 @min-[60rem]:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="@container/cal">
              <div className="grid grid-cols-7 gap-1 @min-[34rem]/cal:gap-1.5">
                {WORK_DAYS.map((d) => (
                  <div
                    key={d.value}
                    className="pb-1 text-center text-xs font-medium text-muted-foreground"
                  >
                    <span className="@min-[34rem]/cal:hidden">{d.short}</span>
                    <span className="hidden @min-[34rem]/cal:inline">{d.abbr}</span>
                  </div>
                ))}
                {calendar
                  ? weeks.flat().map((day, index) =>
                      day ? (
                        <DayCell
                          key={day.date}
                          day={day}
                          isToday={day.date === today}
                          isSelected={day.date === selected}
                          onSelect={() => selectDay(day.date)}
                        />
                      ) : (
                        // Hueco antes del día 1 o después del último.
                        <div key={`hueco-${index}`} aria-hidden="true" />
                      ),
                    )
                  : Array.from({ length: 35 }, (_, index) => (
                      <Skeleton
                        key={index}
                        className="h-14 rounded-lg @min-[34rem]/cal:h-[4.75rem]"
                      />
                    ))}
              </div>

              <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2" aria-label="Qué significa cada color">
                {LEGEND.map(({ tone, label }) => {
                  const Icon = TONE[tone].icon;
                  return (
                    <li key={tone} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      {Icon && <Icon className={cn('h-4 w-4', TONE[tone].text)} aria-hidden="true" />}
                      {label}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                El color de un día trabajado sale de cuánto de su jornada cubrió (lo trabajado más
                lo que cubre un permiso), no de la hora de llegada. El reloj marca los días con
                retardo, que se siguen contando.
              </p>
            </div>

            <div ref={detailRef} className="scroll-mb-4 rounded-xl border bg-slate-50/60 p-4">
              {selectedDay ? (
                <DayDetail
                  key={selectedDay.date}
                  employeeId={employeeId}
                  day={selectedDay}
                  zone={calendar?.timezone ?? null}
                  canManage={canManage}
                  onGiveLeave={() => openLeave(selectedDay)}
                  onCancelLeave={setCancelTarget}
                />
              ) : (
                <div className="flex h-full min-h-40 flex-col items-center justify-center text-center">
                  <ClockIcon className="mb-2 h-8 w-8 text-muted-foreground/40" aria-hidden="true" />
                  <p className="text-sm font-medium">Elige un día</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Aquí verás sus checadas, sus horas y lo que se salió del horario.
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {canManage && (
        <>
          <LeaveDialog
            open={leaveOpen}
            onOpenChange={setLeaveOpen}
            employeeId={employeeId}
            employeeName={employeeName}
            day={leaveDay}
            date={today}
            calendarDays={calendar?.days ?? []}
          />
          <CancelLeaveDialog target={cancelTarget} onClose={() => setCancelTarget(null)} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Totales del mes
// ---------------------------------------------------------------------------

function MonthSummary({ calendar }: { calendar: AttendanceMonthCalendar | null }) {
  if (!calendar) {
    return (
      <div className="grid grid-cols-2 gap-3 @min-[40rem]:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-[4.5rem] rounded-lg" />
        ))}
      </div>
    );
  }

  const { summary, schedule } = calendar;
  // Sin horario no hay contra qué medir; con horario desactivado no se cuentan faltas.
  const canRate = schedule !== null;
  const canCountAbsences = schedule?.active === true;
  // El semáforo del mes: los días trabajados y ya cerrados, todos juntos.
  const fulfillment = monthFulfillment(calendar.days);

  const stats: { tone: CalendarTone; label: string; value: string; hint?: string }[] = [
    {
      tone: 'ok',
      label: 'Asistencias',
      value: String(summary.attended),
      hint: summary.attended === 1 ? 'día con checadas' : 'días con checadas',
    },
  ];
  if (canRate) {
    stats.push({
      tone: fulfillment.level ? FULFILLMENT_TONES[fulfillment.level] : 'ok',
      label: 'Jornada',
      value: fulfillment.percent === null ? '—' : `${fulfillment.percent} %`,
      hint:
        fulfillment.days === 0
          ? 'sin días cerrados'
          : `${fulfillment.full} de ${fulfillment.days} cumplidas`,
    });
  }
  stats.push(
    {
      tone: 'late',
      label: 'Retardos',
      value: canRate ? String(summary.late) : '—',
      hint: !canRate
        ? 'sin horario'
        : summary.lateMinutes > 0
          ? `${summary.lateMinutes} min en total`
          : undefined,
    },
    {
      tone: 'absent',
      label: 'Faltas',
      value: canCountAbsences ? String(summary.absent) : '—',
      hint: canCountAbsences ? undefined : 'sin horario',
    },
    {
      tone: 'open',
      label: 'Incompletos',
      value: canRate ? String(summary.incomplete) : '—',
      hint: canRate ? 'días sin cerrar' : 'sin horario',
    },
  );
  if (summary.vacation > 0) {
    stats.push({
      tone: 'vacation',
      label: 'Vacaciones',
      value: String(summary.vacation),
      hint: summary.vacation === 1 ? 'día' : 'días',
    });
  }
  const leaveDays = summary.leave ?? 0;
  const permitDays = summary.permits ?? 0;
  if (leaveDays > 0 || permitDays > 0) {
    // Días completos con permiso; los ajustes de horario van aparte porque sí asistió.
    stats.push({
      tone: 'leave',
      label: 'Permisos',
      value: String(leaveDays + permitDays),
      hint:
        leaveDays > 0 && permitDays > 0
          ? `${leaveDays} de día · ${permitDays} de horario`
          : leaveDays > 0
            ? leaveDays === 1
              ? 'día completo'
              : 'días completos'
            : permitDays === 1
              ? 'ajuste de horario'
              : 'ajustes de horario',
    });
  }

  return (
    <dl
      className={cn(
        'grid grid-cols-2 gap-3',
        stats.length > 6
          ? '@min-[40rem]:grid-cols-4 @min-[62rem]:grid-cols-7'
          : stats.length > 5
            ? '@min-[40rem]:grid-cols-3 @min-[56rem]:grid-cols-6'
            : stats.length > 4
              ? '@min-[40rem]:grid-cols-5'
              : '@min-[40rem]:grid-cols-4',
      )}
    >
      {stats.map(({ tone, label, value, hint }) => {
        const Icon = TONE[tone].icon;
        return (
          <div key={label} className="rounded-lg border bg-white px-3 py-2">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {Icon && <Icon className={cn('h-4 w-4', TONE[tone].text)} aria-hidden="true" />}
              {label}
            </dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</dd>
            <dd className="h-4 truncate text-xs text-muted-foreground" title={hint}>
              {hint}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Avisos que cambian cómo se lee el mes (sin horario, desde cuándo se cuentan faltas). */
function MonthNotices({ calendar }: { calendar: AttendanceMonthCalendar | null }) {
  if (!calendar) return null;
  const { schedule, trackedSince, to } = calendar;

  let notice: string | null = null;
  if (!schedule) {
    notice =
      'No tiene horario asignado: el calendario muestra sus checadas, pero sin horario no se pueden calcular retardos ni faltas. Se le asigna con el botón Editar.';
  } else if (!schedule.active) {
    notice = `Su horario (${schedule.name ?? schedule.code}) está desactivado: se comparan sus checadas contra él, pero no se cuentan faltas.`;
  } else if (!trackedSince) {
    notice =
      'Todavía no tiene ninguna checada en el sistema: las faltas se empiezan a contar a partir de la primera.';
  } else if (trackedSince > to) {
    notice = `Este mes es anterior a su primera checada en el sistema (${plainDayLabel(trackedSince)}): no se cuentan faltas.`;
  } else if (trackedSince > calendar.from) {
    notice = `Las faltas se cuentan desde su primera checada en el sistema (${plainDayLabel(trackedSince)}).`;
  }
  if (!notice) return null;

  return (
    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {notice}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Un día de la cuadrícula
// ---------------------------------------------------------------------------

function DayCell({
  day,
  isToday,
  isSelected,
  onSelect,
}: {
  day: AttendanceCalendarDay;
  isToday: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  // Día trabajado y ya cerrado: su color es el del semáforo de la jornada.
  const fulfillment = dayFulfillment(day);
  const style = TONE[dayTone(day)];
  const Icon = style.icon;
  // Un día medido dice su porcentaje; los demás, su estado.
  const label = fulfillment ? `${fulfillment.percent} %` : CALENDAR_STATUS_LABELS[day.status];
  // Lo que solo se escribe donde la celda es ancha.
  const wideDetail = fulfillment
    ? ' de jornada'
    : day.status === 'late' && day.lateMinutes
      ? ` ${day.lateMinutes} min`
      : '';
  const times = dayTimesLabel(day);
  const future = day.noneReason === 'future';
  // Asistió con un permiso de horario: el día conserva su estado y lleva la marca.
  const hasPermit = !!day.leave && day.status !== 'leave';
  // Llegó tarde: el color ya no lo dice, así que el retardo va como marca.
  const lateMark = fulfillment?.late === true;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      aria-label={dayAriaLabel(day)}
      title={dayCellTitle(day)}
      className={cn(
        'flex h-14 flex-col items-center gap-0.5 rounded-lg border p-1 text-left transition-colors',
        '@min-[34rem]/cal:h-[4.75rem] @min-[34rem]/cal:items-stretch @min-[34rem]/cal:p-1.5',
        'focus-visible:ring-2 focus-visible:ring-[#0A4B94] focus-visible:ring-offset-1 focus-visible:outline-none',
        style.cell,
        isSelected && 'ring-2 ring-[#0A4B94] ring-offset-1',
      )}
    >
      <span className="flex w-full flex-col items-center gap-0.5 @min-[34rem]/cal:flex-row @min-[34rem]/cal:justify-between">
        <span
          className={cn(
            'flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums',
            isToday ? 'bg-[#0A4B94] text-white' : future ? 'text-slate-400' : 'text-slate-700',
          )}
        >
          {Number(day.date.slice(8))}
        </span>
        <span className="flex items-center gap-0.5">
          {hasPermit && (
            <DocumentCheckIcon
              className={cn('h-3.5 w-3.5 shrink-0', TONE.leave.text)}
              aria-hidden="true"
            />
          )}
          {lateMark && (
            <ClockIcon
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                TONE.late.text,
                // Con la marca del permiso al lado, el reloj espera a que la celda sea ancha.
                hasPermit && 'hidden @min-[40rem]/cal:block',
              )}
              aria-hidden="true"
            />
          )}
          {Icon && <Icon className={cn('h-4 w-4 shrink-0', style.text)} aria-hidden="true" />}
        </span>
      </span>
      {label && (
        <span
          className={cn(
            'hidden truncate text-xs leading-tight font-medium tabular-nums @min-[34rem]/cal:block',
            style.text,
          )}
        >
          {label}
          {wideDetail && (
            <span
              className={cn(
                'hidden',
                // «102 % de jornada» pide una celda más ancha que «Retardo 15 min».
                fulfillment ? '@min-[52rem]/cal:inline' : '@min-[46rem]/cal:inline',
              )}
            >
              {wideDetail}
            </span>
          )}
        </span>
      )}
      {times && (
        <span className="hidden truncate text-[0.6875rem] leading-tight text-slate-600 tabular-nums @min-[34rem]/cal:block">
          {times}
        </span>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Detalle del día elegido
// ---------------------------------------------------------------------------

const STEPS: { key: 'checkInTime' | 'breakOutTime' | 'breakInTime' | 'checkOutTime'; label: string }[] = [
  { key: 'checkInTime', label: 'Entrada' },
  { key: 'breakOutTime', label: 'Salida a comer' },
  { key: 'breakInTime', label: 'Regreso' },
  { key: 'checkOutTime', label: 'Salida' },
];

interface PhotoTarget {
  url: string;
  title: string;
}

function DayDetail({
  employeeId,
  day,
  zone,
  canManage,
  onGiveLeave,
  onCancelLeave,
}: {
  employeeId: string;
  day: AttendanceCalendarDay;
  /** Zona del horario (mig 227); null = las horas son las de la sucursal donde checó. */
  zone: string | null;
  canManage: boolean;
  onGiveLeave: () => void;
  onCancelLeave: (target: CancelLeaveTarget) => void;
}) {
  const hasEvents = day.eventsCount > 0;
  // Las checadas del día (con su foto) se piden hasta que se elige el día: el
  // calendario del mes no firma fotos. Con zona en el horario, el día de la
  // checada puede no ser el que guardó el checador: se pide un día de más por
  // lado y se queda con las que caen en este día EN esa zona.
  const eventsQuery = useEmployeeAttendance(hasEvents ? employeeId : '', {
    from: zone ? addDays(day.date, -1) : day.date,
    to: zone ? addDays(day.date, 1) : day.date,
    page: 1,
    limit: 50,
  });
  const events = useMemo(
    () =>
      (eventsQuery.data?.data ?? [])
        // Mientras llega este día puede seguir en memoria el anterior: no se mezcla.
        .filter((ev) => (zone ? dateInZone(ev.occurredAt, zone) : ev.localDate) === day.date)
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)),
    [eventsQuery.data, day.date, zone],
  );
  /** La hora de una checada como se lee en este día: en la zona del horario si la tiene. */
  const eventTime = (ev: AttendanceEvent): string =>
    (zone ? timeInZone(ev.occurredAt, zone) : '') || ev.localTime.slice(0, 5);
  const [photo, setPhoto] = useState<PhotoTarget | null>(null);

  // El color y la frase del día: su semáforo si se puede medir; si no, su estado.
  const tone = dayTone(day);
  const statusLabel = dayHeadline(day);
  // El retardo de un día que ya va con el color del semáforo.
  const lateBadge = dayLateBadge(day);
  const notes = dayNotes(day);
  const deviations = dayDeviations(day);
  const waivers = dayWaivers(day);
  const schedule = dayScheduleLabel(day);
  // Jornada y comida en barras: solo cuando hay contra qué medirlas (horario de
  // ese día y horas ya cerradas); si no, se quedan los renglones de texto.
  const workProgress = dayWorkProgress(day);
  const lunchProgress = dayLunchProgress(day);
  const leave = day.leave ?? null;
  // Un permiso de varios días dice su rango: cancelarlo los cancela todos.
  const leaveSpan = leave ? leaveSpanLabel(leave) : '';
  // Fuera de su relación laboral no hay nada que autorizar.
  const canGiveLeave = canManage && !leave && day.noneReason !== 'not_employed';

  return (
    <div className="@container/detail space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">{longDayLabel(day.date)}</h3>
        {(statusLabel || lateBadge) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {statusLabel && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                  TONE[tone].pill,
                )}
              >
                {statusLabel}
              </span>
            )}
            {lateBadge && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                  TONE.late.pill,
                )}
              >
                {lateBadge}
              </span>
            )}
          </div>
        )}
      </div>

      {notes.length > 0 && (
        <ul className="space-y-1 text-sm text-slate-700">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}

      {leave && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <p className="flex items-center gap-1 text-xs font-medium text-indigo-800">
              <DocumentCheckIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {leave.scope === 'hours' ? 'Permiso de horario' : 'Permiso de día completo'}
            </p>
            {leave.number && (
              <span className="shrink-0 text-xs text-indigo-800 tabular-nums">{leave.number}</span>
            )}
          </div>
          <p className="mt-0.5 text-sm font-semibold text-indigo-950">{leave.typeLabel}</p>
          {leave.scope === 'day' && (
            <p className="text-xs text-indigo-800">
              {[leave.withPay ? 'Con goce de sueldo' : 'Sin goce de sueldo', leaveSpan]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {leave.reason && <p className="mt-0.5 text-sm text-indigo-950">{leave.reason}</p>}
          {waivers.length > 0 && (
            <dl className="mt-1.5 space-y-0.5 border-t border-indigo-200 pt-1.5 text-sm">
              {waivers.map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-indigo-900">{label}</dt>
                  <dd className="font-semibold text-indigo-950 tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {canManage && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="mt-1 h-auto p-0 text-xs text-indigo-900"
              onClick={() =>
                onCancelLeave({
                  id: leave.id,
                  number: leave.number,
                  typeLabel: leave.typeLabel,
                  dates: leaveSpan || shortDate(leave.startDate ?? day.date),
                })
              }
            >
              Cancelar este permiso
            </Button>
          )}
        </div>
      )}

      {schedule && (
        <p className="text-xs text-muted-foreground">
          Horario del día: <span className="font-medium text-slate-700">{schedule}</span>
          {day.scheduleDayOverride ? ' (horario especial de ese día)' : ''}
        </p>
      )}

      {zone && (hasEvents || schedule) && (
        <p className="text-xs text-muted-foreground">
          Las horas de este día están en <span className="font-medium text-slate-700">{scheduleTimezoneShort(zone)}</span>
          , la zona de su horario.
        </p>
      )}

      {hasEvents && (
        <>
          <dl className="grid grid-cols-2 gap-2 @min-[32rem]/detail:grid-cols-4">
            {STEPS.map(({ key, label }) => (
              <div key={key} className="rounded-lg border bg-white px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd
                  className={cn(
                    'text-base font-semibold tabular-nums',
                    !day[key] && 'text-muted-foreground',
                  )}
                >
                  {day[key] ?? '—'}
                </dd>
              </div>
            ))}
          </dl>

          <DayProgressBars work={workProgress} lunch={lunchProgress} />

          {(!workProgress ||
            (!lunchProgress && day.breakMinutes !== null) ||
            deviations.length > 0) && (
            <dl className="space-y-1 text-sm">
              {!workProgress && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Horas trabajadas</dt>
                  <dd className="font-medium tabular-nums">
                    {day.hoursWorked === null ? 'Sin cerrar' : hoursLabel(day.hoursWorked)}
                  </dd>
                </div>
              )}
              {!lunchProgress && day.breakMinutes !== null && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Comida</dt>
                  <dd className="font-medium tabular-nums">{day.breakMinutes} min</dd>
                </div>
              )}
              {deviations.map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-amber-800">{label}</dt>
                  <dd className="font-semibold text-amber-900 tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              {day.eventsCount === 1 ? 'Su checada' : `Sus ${day.eventsCount} checadas`}
            </p>
            {events.length === 0 ? (
              eventsQuery.isError ? (
                <p className="text-xs text-muted-foreground">
                  No se pudieron cargar las checadas de este día.
                </p>
              ) : (
                <div className="space-y-2">
                  {Array.from({ length: Math.min(day.eventsCount, 4) }, (_, index) => (
                    <Skeleton key={index} className="h-11 rounded-md" />
                  ))}
                </div>
              )
            ) : (
              <ul className="space-y-3">
                {events.map((ev) => (
                  <EventRow
                    key={ev.id}
                    event={ev}
                    time={eventTime(ev)}
                    onPhoto={() => {
                      if (!ev.photoUrl) return;
                      setPhoto({
                        url: ev.photoUrl,
                        title: `${EVENT_TYPE_LABELS[ev.eventType] ?? ev.eventType} · ${eventTime(ev)}`,
                      });
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {canGiveLeave && (
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={onGiveLeave}>
          <DocumentCheckIcon className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Dar permiso para este día
        </Button>
      )}

      <Dialog open={!!photo} onOpenChange={(open) => !open && setPhoto(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{photo?.title ?? 'Foto de la checada'}</DialogTitle>
            <DialogDescription>{longDayLabel(day.date)}</DialogDescription>
          </DialogHeader>
          {photo && (
            // La foto llega como URL firmada de 15 minutos: no pasa por el optimizador de Next.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo.url}
              alt="Foto tomada al checar"
              className="max-h-[70vh] w-full rounded-md object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EventRow({
  event,
  time,
  onPhoto,
}: {
  event: AttendanceEvent;
  /** 'HH:MM' ya en la zona que corresponde. */
  time: string;
  onPhoto: () => void;
}) {
  const thumb = event.photoThumbUrl ?? event.photoUrl;
  return (
    <li className="flex gap-3">
      {thumb ? (
        <button
          type="button"
          onClick={onPhoto}
          title="Ver foto"
          className="block h-11 w-11 shrink-0 overflow-hidden rounded-md border border-border transition-opacity hover:opacity-80"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb} alt="Foto tomada al checar" className="h-full w-full object-cover" />
        </button>
      ) : (
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-dashed text-center text-[0.625rem] leading-tight text-muted-foreground"
          title={event.photoError ?? undefined}
        >
          {event.photoError ? 'Foto fallida' : 'Sin foto'}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold tabular-nums">{time}</span>
          <Badge variant={EVENT_TYPE_VARIANTS[event.eventType] ?? 'secondary'}>
            {EVENT_TYPE_LABELS[event.eventType] ?? event.eventType}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {[
            event.branchName,
            ATTENDANCE_METHOD_LABELS[event.method] ?? event.method,
            event.registeredBy ? `por ${event.registeredBy.name}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {event.notes && <p className="mt-0.5 text-xs text-slate-600">{event.notes}</p>}
      </div>
    </li>
  );
}
