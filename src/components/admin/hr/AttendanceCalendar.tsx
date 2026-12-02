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

import { useMemo, useRef, useState, type ComponentType, type SVGProps } from 'react';
import Link from 'next/link';
import {
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  EllipsisHorizontalCircleIcon,
  ExclamationCircleIcon,
  FlagIcon,
  MoonIcon,
  SunIcon,
  XCircleIcon,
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
  CALENDAR_STATUS_TONES,
  calendarWeeks,
  dayAriaLabel,
  dayDeviations,
  dayNotes,
  dayScheduleLabel,
  dayTimesLabel,
  hoursLabel,
  longDayLabel,
  monthLabel,
  monthOf,
  plainDayLabel,
  shiftMonth,
  type CalendarTone,
} from '@/lib/attendance/calendar';
import { dateInZone, scheduleTimezoneShort, timeInZone } from '@/lib/attendance/timezones';
import {
  ATTENDANCE_METHOD_LABELS,
  EVENT_TYPE_LABELS,
  EVENT_TYPE_VARIANTS,
  WORK_DAYS,
  type AttendanceCalendarDay,
  type AttendanceEvent,
  type AttendanceMonthCalendar,
} from '@/types/hr';

type IconType = ComponentType<SVGProps<SVGSVGElement>>;

/** Color de cada familia: fondo de la celda, texto y la pastilla del detalle. */
const TONE: Record<
  CalendarTone,
  { cell: string; text: string; pill: string; icon: IconType | null }
> = {
  ok: {
    cell: 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100',
    text: 'text-emerald-700',
    pill: 'bg-emerald-100 text-emerald-800',
    icon: CheckCircleIcon,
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

/** Lo que explica la leyenda, en el orden en que se lee un mes. */
const LEGEND: { tone: CalendarTone; label: string }[] = [
  { tone: 'ok', label: 'A tiempo / asistió' },
  { tone: 'late', label: 'Retardo' },
  { tone: 'absent', label: 'Falta' },
  { tone: 'open', label: 'Incompleto o en curso' },
  { tone: 'vacation', label: 'Vacaciones' },
  { tone: 'holiday', label: 'Festivo' },
  { tone: 'rest', label: 'Descanso' },
];

export function AttendanceCalendar({ employeeId }: { employeeId: string }) {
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
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/rrhh/asistencia?employeeId=${employeeId}`}>Ver listado completo</Link>
        </Button>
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
            </div>

            <div ref={detailRef} className="scroll-mb-4 rounded-xl border bg-slate-50/60 p-4">
              {selectedDay ? (
                <DayDetail
                  key={selectedDay.date}
                  employeeId={employeeId}
                  day={selectedDay}
                  zone={calendar?.timezone ?? null}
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
    </div>
  );
}

// ---------------------------------------------------------------------------
// Totales del mes
// ---------------------------------------------------------------------------

function MonthSummary({ calendar }: { calendar: AttendanceMonthCalendar | null }) {
  if (!calendar) {
    return (
      <div className="grid grid-cols-2 gap-3 @min-[40rem]:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-[4.5rem] rounded-lg" />
        ))}
      </div>
    );
  }

  const { summary, schedule } = calendar;
  // Sin horario no hay contra qué medir; con horario desactivado no se cuentan faltas.
  const canRate = schedule !== null;
  const canCountAbsences = schedule?.active === true;

  const stats: { tone: CalendarTone; label: string; value: string; hint?: string }[] = [
    {
      tone: 'ok',
      label: 'Asistencias',
      value: String(summary.attended),
      hint: summary.attended === 1 ? 'día con checadas' : 'días con checadas',
    },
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
  ];
  if (summary.vacation > 0) {
    stats.push({
      tone: 'vacation',
      label: 'Vacaciones',
      value: String(summary.vacation),
      hint: summary.vacation === 1 ? 'día' : 'días',
    });
  }

  return (
    <dl
      className={cn(
        'grid grid-cols-2 gap-3',
        stats.length > 4 ? '@min-[40rem]:grid-cols-5' : '@min-[40rem]:grid-cols-4',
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
            <dd className="h-4 truncate text-xs text-muted-foreground">{hint}</dd>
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
  const tone = CALENDAR_STATUS_TONES[day.status] ?? 'empty';
  const style = TONE[tone];
  const Icon = style.icon;
  const label = CALENDAR_STATUS_LABELS[day.status];
  // Los minutos del retardo solo se escriben donde la celda es ancha.
  const lateDetail = day.status === 'late' && day.lateMinutes ? ` ${day.lateMinutes} min` : '';
  const times = dayTimesLabel(day);
  const future = day.noneReason === 'future';

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      aria-label={dayAriaLabel(day)}
      title={day.holidayName ?? undefined}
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
        {Icon && <Icon className={cn('h-4 w-4 shrink-0', style.text)} aria-hidden="true" />}
      </span>
      {label && (
        <span
          className={cn(
            'hidden truncate text-xs leading-tight font-medium @min-[34rem]/cal:block',
            style.text,
          )}
        >
          {label}
          {lateDetail && <span className="hidden @min-[46rem]/cal:inline">{lateDetail}</span>}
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
}: {
  employeeId: string;
  day: AttendanceCalendarDay;
  /** Zona del horario (mig 227); null = las horas son las de la sucursal donde checó. */
  zone: string | null;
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

  const tone = CALENDAR_STATUS_TONES[day.status] ?? 'empty';
  const statusLabel = CALENDAR_STATUS_LABELS[day.status];
  const notes = dayNotes(day);
  const deviations = dayDeviations(day);
  const schedule = dayScheduleLabel(day);

  return (
    <div className="@container/detail space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">{longDayLabel(day.date)}</h3>
        {statusLabel && (
          <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', TONE[tone].pill)}>
            {statusLabel}
          </span>
        )}
      </div>

      {notes.length > 0 && (
        <ul className="space-y-1 text-sm text-slate-700">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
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

          <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Horas trabajadas</dt>
              <dd className="font-medium tabular-nums">
                {day.hoursWorked === null ? 'Sin cerrar' : hoursLabel(day.hoursWorked)}
              </dd>
            </div>
            {day.breakMinutes !== null && (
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
