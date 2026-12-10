'use client';

// Calendario GENERAL del mes (pestaña «Calendario» de RRHH › Asistencia).
//
// Pedido de Sistemas (9-dic-2026): "una pestaña para ver el calendario, para que
// se vea una vista general del corporativo".
//
// Dos maneras de leer el mismo mes:
//   · Por día: el calendario con cuántos asistieron, llegaron tarde o faltaron
//     cada día; al tocar un día se ve quiénes.
//   · Por colaborador: un renglón por persona y una columna por día.
//
// El servidor califica a cada persona con las MISMAS reglas del calendario de su
// expediente (AttendanceCalendar); aquí solo se pinta. El color nunca es el único
// aviso: cada cuenta lleva icono y número, y cada celda su letra y su título.

import { memo, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  FlagIcon,
  UsersIcon,
} from '@heroicons/react/16/solid';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { todayCdmx } from '@/app/admin/rrhh/hr-utils';
import { useAttendanceOverview } from '@/hooks/useHR';
import {
  CALENDAR_STATUS_TONES,
  calendarWeeks,
  longDayLabel,
  monthLabel,
  monthOf,
  shiftMonth,
  type CalendarTone,
} from '@/lib/attendance/calendar';
import {
  OVERVIEW_CELL_CODES,
  OVERVIEW_CODE_LEGEND,
  OVERVIEW_SORT_LABELS,
  isOverviewSort,
  overviewCellTitle,
  overviewDayAriaLabel,
  overviewDayGroups,
  overviewDayLines,
  overviewEmployeeName,
  overviewEmployeeNote,
  sortOverviewEmployees,
  type OverviewDayGroup,
  type OverviewSort,
} from '@/lib/attendance/overview';
import {
  WORK_DAYS,
  type AttendanceMonthOverview,
  type AttendanceOverviewDay,
  type AttendanceOverviewEmployee,
} from '@/types/hr';
import { CALENDAR_TONE_STYLES as TONE } from './attendance-tones';

type OverviewView = 'dia' | 'persona';

/** Cuántos renglones caben en un día de la cuadrícula; el resto se ve al tocarlo. */
const MAX_DAY_LINES = 4;

/**
 * Al elegir un día, lo que urge (faltas, retardos, incompletos, sin checar) enseña
 * de entrada sus primeros nombres; los demás grupos abren recogidos. Así caben
 * todos los grupos a la vista aunque el día tenga cientos de personas.
 */
const URGENT_GROUPS = new Set(['absent', 'late', 'incomplete', 'pending']);
const URGENT_PREVIEW = 6;

const numberFormat = new Intl.NumberFormat('es-MX');

export function AttendanceOverview({
  month,
  branchId,
  branchName,
  search,
  onMonthChange,
  onOpenDay,
}: {
  /** 'YYYY-MM'. */
  month: string;
  branchId?: string;
  /** Nombre de la sucursal del filtro (para el aviso); undefined = todas. */
  branchName?: string;
  search?: string;
  onMonthChange: (month: string) => void;
  /** Abre el resumen del día (con fotos y los cuatro tiempos) de esa fecha. */
  onOpenDay: (date: string) => void;
}) {
  // Se fija una vez por montaje: es solo el día con el que abre la pestaña.
  const clientToday = useMemo(() => todayCdmx(), []);
  const [view, setView] = useState<OverviewView>('dia');
  const [sort, setSort] = useState<OverviewSort>('name');
  const [selected, setSelected] = useState<string | null>(() =>
    monthOf(clientToday) === month ? clientToday : null,
  );

  const { data, isError, isFetching, isPlaceholderData, refetch } = useAttendanceOverview({
    month,
    branchId,
    search,
  });
  // Mientras llega el mes pedido puede seguir en memoria el anterior: no se pinta.
  const overview = data && data.month === month ? data : null;
  const today = overview?.today ?? clientToday;

  const goToMonth = (next: string) => {
    onMonthChange(next);
    // Al volver al mes en curso se abre el día de hoy; en otro mes, ninguno.
    setSelected(next === monthOf(today) ? today : null);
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
    <div className="@container space-y-4">
      {/* Mes, navegación y manera de verlo */}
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

        <Tabs value={view} onValueChange={(v) => setView(v === 'persona' ? 'persona' : 'dia')}>
          <TabsList aria-label="Cómo ver el mes">
            <TabsTrigger value="dia">Por día</TabsTrigger>
            <TabsTrigger value="persona">Por colaborador</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isError && !overview ? (
        <div className="rounded-lg border border-dashed bg-white p-8 text-center">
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
        // Con otro filtro en camino se sigue viendo lo anterior, atenuado.
        <div className={cn('space-y-4 transition-opacity', isPlaceholderData && 'opacity-60')}>
          <MonthTotals overview={overview} />
          <MonthNotices overview={overview} branchName={branchName} />

          {overview && overview.employees.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-white p-10 text-center">
              <UsersIcon
                className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40"
                aria-hidden="true"
              />
              <p className="text-sm font-medium">No hay colaboradores que mostrar</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Con estos filtros nadie tiene horario asignado ni checadas en {monthLabel(month)}.
              </p>
            </div>
          ) : view === 'dia' ? (
            <div className="grid gap-6 @min-[62rem]:grid-cols-[minmax(0,1fr)_22rem]">
              <DayGrid
                overview={overview}
                today={today}
                selected={selected}
                onSelect={selectDay}
              />
              <div ref={detailRef} className="scroll-mb-4 self-start rounded-xl border bg-white p-4">
                {overview && selected ? (
                  <DayDetail
                    key={selected}
                    overview={overview}
                    date={selected}
                    onOpenDay={onOpenDay}
                  />
                ) : (
                  <div className="flex min-h-40 flex-col items-center justify-center text-center">
                    <ClockIcon
                      className="mb-2 h-8 w-8 text-muted-foreground/40"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium">Elige un día</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Aquí verás quién faltó, quién llegó tarde y quién asistió.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <PeopleMatrix
              overview={overview}
              today={today}
              sort={sort}
              onSortChange={setSort}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Contorno de la letra del día en que la persona asistió con un permiso de horario. */
const PERMIT_RING = 'ring-2 ring-indigo-500 ring-offset-1';

// ---------------------------------------------------------------------------
// Totales del mes (una franja: lo principal es el calendario)
// ---------------------------------------------------------------------------

function MonthTotals({ overview }: { overview: AttendanceMonthOverview | null }) {
  if (!overview) return <Skeleton className="h-[3.75rem] rounded-lg" />;
  const { summary } = overview;

  const stats: { tone: CalendarTone | null; label: string; value: number; hint?: string }[] = [
    { tone: null, label: 'Colaboradores', value: summary.employees },
    { tone: 'ok', label: 'Asistencias', value: summary.attended },
    {
      tone: 'late',
      label: 'Retardos',
      value: summary.late,
      hint:
        summary.lateMinutes > 0 ? `${numberFormat.format(summary.lateMinutes)} min` : undefined,
    },
    { tone: 'absent', label: 'Faltas', value: summary.absent },
    { tone: 'open', label: 'Incompletos', value: summary.incomplete },
  ];
  if (summary.vacation > 0) {
    stats.push({ tone: 'vacation', label: 'Días de vacaciones', value: summary.vacation });
  }
  const leaveDays = summary.leave ?? 0;
  const permitDays = summary.permits ?? 0;
  if (leaveDays > 0 || permitDays > 0) {
    stats.push({
      tone: 'leave',
      label: 'Días con permiso',
      value: leaveDays,
      hint: permitDays > 0 ? `+ ${numberFormat.format(permitDays)} de horario` : undefined,
    });
  }

  return (
    <dl
      className="flex flex-wrap gap-x-8 gap-y-2 rounded-lg border bg-white px-4 py-2.5"
      aria-label="Totales del mes, en días por persona"
    >
      {stats.map(({ tone, label, value, hint }) => {
        const Icon = tone ? TONE[tone].icon : UsersIcon;
        return (
          <div key={label}>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {Icon && (
                <Icon
                  className={cn('h-4 w-4', tone ? TONE[tone].text : 'text-slate-500')}
                  aria-hidden="true"
                />
              )}
              {label}
            </dt>
            <dd className="text-lg leading-tight font-semibold tabular-nums">
              {numberFormat.format(value)}
              {hint && (
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">{hint}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Lo que cambia cómo se lee el mes: a quién incluye y a quién no. */
function MonthNotices({
  overview,
  branchName,
}: {
  overview: AttendanceMonthOverview | null;
  branchName?: string;
}) {
  if (!overview) return null;
  const notes: string[] = [];
  if (overview.branchId) {
    notes.push(
      `Se muestra a quienes pertenecen a ${branchName ?? 'esta sucursal'} o checaron ahí en el mes o en el mes anterior.`,
    );
  }
  if (overview.withoutSchedule > 0) {
    notes.push(
      overview.withoutSchedule === 1
        ? '1 colaborador activo no aparece: no tiene horario asignado ni checadas este mes.'
        : `${overview.withoutSchedule} colaboradores activos no aparecen: no tienen horario asignado ni checadas este mes.`,
    );
  }
  if (notes.length === 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Asistencias, retardos y faltas se cuentan en días por persona. {notes.join(' ')}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Por día: el calendario del mes
// ---------------------------------------------------------------------------

function DayGrid({
  overview,
  today,
  selected,
  onSelect,
}: {
  overview: AttendanceMonthOverview | null;
  today: string;
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  const weeks = useMemo(() => calendarWeeks(overview?.days ?? []), [overview]);

  return (
    <div className="@container/cal">
      <div className="grid grid-cols-7 gap-1 @min-[34rem]/cal:gap-1.5">
        {WORK_DAYS.map((d) => (
          <div key={d.value} className="pb-1 text-center text-xs font-medium text-muted-foreground">
            <span className="@min-[34rem]/cal:hidden">{d.short}</span>
            <span className="hidden @min-[34rem]/cal:inline">{d.abbr}</span>
          </div>
        ))}
        {overview
          ? weeks.flat().map((day, index) =>
              day ? (
                <DayCell
                  key={day.date}
                  day={day}
                  isToday={day.date === today}
                  isFuture={day.date > today}
                  isSelected={day.date === selected}
                  onSelect={() => onSelect(day.date)}
                />
              ) : (
                // Hueco antes del día 1 o después del último.
                <div key={`hueco-${index}`} aria-hidden="true" />
              ),
            )
          : Array.from({ length: 35 }, (_, index) => (
              <Skeleton key={index} className="h-[6.5rem] rounded-lg" />
            ))}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2" aria-label="Qué significa cada icono">
        {(
          [
            ['ok', 'Asistieron'],
            ['late', 'Retardos'],
            ['absent', 'Faltas'],
            ['pending', 'Sin checar (hoy)'],
            ['open', 'Incompletos'],
            ['vacation', 'De vacaciones'],
            ['leave', 'Con permiso'],
            ['holiday', 'Festivo'],
          ] as [CalendarTone, string][]
        ).map(([tone, label]) => {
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
  );
}

function DayCell({
  day,
  isToday,
  isFuture,
  isSelected,
  onSelect,
}: {
  day: AttendanceOverviewDay;
  isToday: boolean;
  isFuture: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const lines = overviewDayLines(day);
  const shown = lines.slice(0, MAX_DAY_LINES);
  const empty = lines.length === 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      aria-label={overviewDayAriaLabel(day)}
      title={day.holidayName ?? undefined}
      className={cn(
        'flex h-[6.5rem] flex-col gap-0.5 overflow-hidden rounded-lg border p-1 text-left transition-colors',
        '@min-[34rem]/cal:p-1.5',
        'focus-visible:ring-2 focus-visible:ring-[#0A4B94] focus-visible:ring-offset-1 focus-visible:outline-none',
        empty
          ? 'border-transparent bg-slate-50 hover:bg-slate-100'
          : 'border-slate-200 bg-white hover:bg-slate-50',
        day.holidayName && 'border-slate-300 bg-slate-100',
        isSelected && 'ring-2 ring-[#0A4B94] ring-offset-1',
      )}
    >
      <span className="flex w-full items-center justify-between gap-1">
        <span
          className={cn(
            'flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums',
            isToday ? 'bg-[#0A4B94] text-white' : isFuture ? 'text-slate-400' : 'text-slate-700',
          )}
        >
          {Number(day.date.slice(8))}
        </span>
        {day.holidayName && (
          <FlagIcon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        )}
      </span>
      {shown.map((line) => {
        const Icon = TONE[line.tone].icon;
        return (
          <span
            key={line.key}
            className={cn(
              'flex items-center gap-1 text-[0.6875rem] leading-tight',
              TONE[line.tone].text,
            )}
          >
            {Icon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
            <span className="font-semibold tabular-nums">{line.count}</span>
            <span className="hidden truncate @min-[46rem]/cal:inline">{line.label}</span>
          </span>
        );
      })}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Por día: quiénes, el día elegido
// ---------------------------------------------------------------------------

function DayDetail({
  overview,
  date,
  onOpenDay,
}: {
  overview: AttendanceMonthOverview;
  date: string;
  onOpenDay: (date: string) => void;
}) {
  const groups = useMemo(() => overviewDayGroups(overview, date), [overview, date]);
  const day = overview.days.find((d) => d.date === date);
  const hasEvents = (day?.counts.attended ?? 0) > 0;
  const lines = day ? overviewDayLines(day) : [];

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold">{longDayLabel(date)}</h3>
        {day?.holidayName && (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
            <FlagIcon className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Día festivo: {day.holidayName}
          </p>
        )}
      </div>

      {lines.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Resumen del día">
          {lines.map((line) => (
            <li key={line.key} className={cn('text-xs', TONE[line.tone].text)}>
              <span className="font-semibold tabular-nums">{line.count}</span> {line.label}
            </li>
          ))}
        </ul>
      )}

      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {date > overview.today
            ? 'Este día todavía no llega.'
            : 'Sin registros: nadie checó y a nadie le tocaba trabajar (o es anterior a sus primeras checadas).'}
        </p>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <DayGroupList key={group.status} group={group} />
          ))}
        </div>
      )}

      {hasEvents && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => onOpenDay(date)}
        >
          Ver el resumen de este día
        </Button>
      )}
    </div>
  );
}

function DayGroupList({ group }: { group: OverviewDayGroup }) {
  const preview = URGENT_GROUPS.has(group.status) ? URGENT_PREVIEW : 0;
  const collapsible = group.people.length > preview;
  const [open, setOpen] = useState(false);
  const Icon = TONE[group.tone].icon;
  const people = open ? group.people : group.people.slice(0, preview);
  const hidden = group.people.length - people.length;

  return (
    <section>
      <h4 className="flex items-center gap-1.5 text-xs font-semibold">
        {Icon && <Icon className={cn('h-4 w-4', TONE[group.tone].text)} aria-hidden="true" />}
        <span className={TONE[group.tone].text}>{group.label}</span>
        <span
          className={cn(
            'rounded-full px-1.5 py-0.5 text-[0.6875rem] tabular-nums',
            TONE[group.tone].pill,
          )}
        >
          {group.people.length}
        </span>
        {collapsible && (
          <button
            type="button"
            className="ml-auto text-xs font-normal text-primary underline"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Ver menos' : preview === 0 ? 'Ver quiénes' : `Ver los ${hidden} restantes`}
          </button>
        )}
      </h4>
      {people.length > 0 && (
        <ul className="mt-1.5 divide-y divide-slate-100">
          {people.map(({ employee, detail }) => (
            <li
              key={employee.employeeId}
              className="flex items-baseline justify-between gap-3 py-1.5 text-sm"
            >
              <Link
                href={`/admin/rrhh/empleados/${employee.employeeId}?tab=asistencia`}
                className="min-w-0 truncate hover:text-primary hover:underline"
                title="Abrir su expediente"
              >
                {overviewEmployeeName(employee)}
              </Link>
              {detail && (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {detail}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Por colaborador: un renglón por persona, una columna por día
// ---------------------------------------------------------------------------

function PeopleMatrix({
  overview,
  today,
  sort,
  onSortChange,
}: {
  overview: AttendanceMonthOverview | null;
  today: string;
  sort: OverviewSort;
  onSortChange: (sort: OverviewSort) => void;
}) {
  const rows = useMemo(
    () => sortOverviewEmployees(overview?.employees ?? [], sort),
    [overview, sort],
  );

  if (!overview) return <Skeleton className="h-96 rounded-lg" />;
  const { days } = overview;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {rows.length === 1 ? '1 colaborador' : `${numberFormat.format(rows.length)} colaboradores`}
        </p>
        <div className="flex items-center gap-2">
          <span id="overview-sort-label" className="text-xs text-muted-foreground">
            Ordenar por
          </span>
          <Select
            value={sort}
            onValueChange={(value) => onSortChange(isOverviewSort(value) ? value : 'name')}
          >
            <SelectTrigger className="h-9 w-40" aria-labelledby="overview-sort-label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(OVERVIEW_SORT_LABELS) as OverviewSort[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {OVERVIEW_SORT_LABELS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="max-h-[70vh] overflow-auto rounded-lg border bg-white">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <caption className="sr-only">
            Asistencia de {monthLabel(overview.month)}: un renglón por colaborador y una columna
            por día
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 left-0 z-30 min-w-[13rem] border-r border-b bg-slate-50 px-3 py-2 text-left font-medium text-slate-600"
              >
                Colaborador
              </th>
              {(
                [
                  ['Asist.', 'Días con checadas'],
                  ['Ret.', 'Retardos'],
                  ['Faltas', 'Faltas'],
                ] as const
              ).map(([label, title]) => (
                <th
                  key={label}
                  scope="col"
                  title={title}
                  className="sticky top-0 z-20 border-b bg-slate-50 px-2 py-2 text-right font-medium text-slate-600"
                >
                  {label}
                </th>
              ))}
              {days.map((day, index) => {
                const weekday = WORK_DAYS[day.isoWeekday - 1];
                const isToday = day.date === today;
                return (
                  <th
                    key={day.date}
                    scope="col"
                    title={
                      day.holidayName
                        ? `${longDayLabel(day.date)} · Festivo: ${day.holidayName}`
                        : longDayLabel(day.date)
                    }
                    className={cn(
                      'sticky top-0 z-20 border-b bg-slate-50 px-0.5 py-1 text-center font-medium',
                      index === 0 && 'border-l',
                      day.isoWeekday >= 6 || day.holidayName ? 'text-slate-400' : 'text-slate-600',
                    )}
                  >
                    <span className="block text-[0.625rem] leading-none">{weekday?.short}</span>
                    <span
                      className={cn(
                        'mx-auto mt-0.5 flex h-5 w-6 items-center justify-center rounded-full tabular-nums',
                        isToday && 'bg-[#0A4B94] text-white',
                      )}
                    >
                      {Number(day.date.slice(8))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((employee) => (
              <PersonRow key={employee.employeeId} employee={employee} days={days} />
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-2" aria-label="Qué significa cada letra">
        {OVERVIEW_CODE_LEGEND.map(({ code, tone, label }) => (
          <li key={code} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={cn(
                'flex h-5 min-w-5 items-center justify-center rounded px-1 text-[0.625rem] font-semibold',
                TONE[tone].pill,
                tone === 'pending' && 'border border-dashed border-amber-300',
              )}
              aria-hidden="true"
            >
              {code}
            </span>
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span
            className={cn(
              'flex h-5 min-w-5 items-center justify-center rounded px-1 text-[0.625rem] font-semibold',
              TONE.ok.pill,
              PERMIT_RING,
            )}
            aria-hidden="true"
          >
            A
          </span>
          Contorno morado: ese día tuvo permiso de horario
        </li>
      </ul>
    </div>
  );
}

/** Con memo: cambiar el orden mueve los renglones sin volver a pintar sus 31 celdas. */
const PersonRow = memo(function PersonRow({
  employee,
  days,
}: {
  employee: AttendanceOverviewEmployee;
  days: AttendanceOverviewDay[];
}) {
  const note = overviewEmployeeNote(employee);
  const { summary, scheduleActive } = employee;
  const secondary = [employee.departmentName, employee.noiNumber ?? employee.employeeNumber]
    .filter(Boolean)
    .join(' · ');

  return (
    <tr className="group">
      <th
        scope="row"
        className="sticky left-0 z-10 max-w-[16rem] border-r border-b bg-white px-3 py-1.5 text-left font-normal group-hover:bg-slate-50"
      >
        <Link
          href={`/admin/rrhh/empleados/${employee.employeeId}?tab=asistencia`}
          className="block truncate text-sm font-medium text-slate-900 hover:text-primary hover:underline"
          title="Abrir su expediente"
        >
          {overviewEmployeeName(employee)}
        </Link>
        <span
          className={cn(
            'block truncate text-[0.6875rem]',
            note ? 'text-amber-800' : 'text-muted-foreground',
          )}
          title={note || undefined}
        >
          {note || secondary || ' '}
        </span>
      </th>
      <td className="border-b px-2 text-right text-sm tabular-nums group-hover:bg-slate-50">
        {summary.attended}
      </td>
      <td
        className={cn(
          'border-b px-2 text-right text-sm tabular-nums group-hover:bg-slate-50',
          summary.late > 0 ? 'font-semibold text-amber-800' : 'text-muted-foreground',
        )}
        title={summary.lateMinutes > 0 ? `${summary.lateMinutes} min en total` : undefined}
      >
        {scheduleActive || summary.late > 0 ? summary.late : '—'}
      </td>
      <td
        className={cn(
          'border-b px-2 text-right text-sm tabular-nums group-hover:bg-slate-50',
          summary.absent > 0 ? 'font-semibold text-red-700' : 'text-muted-foreground',
        )}
      >
        {scheduleActive ? summary.absent : '—'}
      </td>
      {days.map((day, index) => {
        const cell = employee.days[index];
        const code = cell ? OVERVIEW_CELL_CODES[cell.status] : '';
        const tone = cell ? CALENDAR_STATUS_TONES[cell.status] : 'empty';
        return (
          <td
            key={day.date}
            className={cn('border-b p-0.5 group-hover:bg-slate-50', index === 0 && 'border-l')}
          >
            {cell && code ? (
              <span
                title={overviewCellTitle(day.date, cell)}
                className={cn(
                  'mx-auto flex h-6 w-6 items-center justify-center rounded text-[0.625rem] font-semibold',
                  TONE[tone].pill,
                  tone === 'pending' && 'border border-dashed border-amber-300',
                  cell.permit && PERMIT_RING,
                )}
              >
                {code}
              </span>
            ) : (
              <span
                className="mx-auto block h-6 w-6"
                title={cell ? overviewCellTitle(day.date, cell) : undefined}
              />
            )}
          </td>
        );
      })}
    </tr>
  );
});
