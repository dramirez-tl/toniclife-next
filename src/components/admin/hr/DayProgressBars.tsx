// Barras del día en el detalle del calendario del expediente: la jornada (lo que
// debía trabajar contra lo que trabajó) y la comida (lo que tiene contra lo que tomó).
//
// Pedido de Sistemas (10-dic-2026): verlo con barras, incluido lo que se pasó y
// lo que cubrió el permiso. Los tramos los arma lib/attendance/day-progress.ts
// con lo que el servidor ya manda; aquí solo se pintan.
//
// Cada tramo lleva su color Y su texto en la leyenda: el color nunca es el
// único aviso. El permiso usa el mismo índigo que en el resto del calendario.

import { cn } from '@/lib/utils';
import {
  lunchAriaLabel,
  lunchHeadline,
  lunchLegend,
  lunchMinutesLabel,
  minutesLabel,
  workAriaLabel,
  workHeadline,
  workLegend,
  type DayLunchProgress,
  type DayWorkProgress,
  type LunchSegmentKind,
  type ProgressLegendItem,
  type ProgressSegment,
  type WorkSegmentKind,
} from '@/lib/attendance/day-progress';

const WORK_COLORS: Record<WorkSegmentKind, string> = {
  worked: 'bg-emerald-500',
  extra: 'bg-emerald-700',
  permit: 'bg-indigo-400',
  missing: 'bg-amber-400',
  pending: 'bg-slate-300',
};

const LUNCH_COLORS: Record<LunchSegmentKind, string> = {
  taken: 'bg-sky-500',
  tolerated: 'bg-sky-300',
  waived: 'bg-indigo-400',
  counted: 'bg-amber-500',
  unused: 'bg-slate-200',
};

/** Color de la frase que resume la jornada. */
function workHeadlineTone(progress: DayWorkProgress): string {
  if (progress.open) return 'text-sky-800';
  if (progress.missingMinutes > 0) return 'text-amber-800';
  if (progress.permitMinutes > 0) return 'text-indigo-800';
  return 'text-emerald-700';
}

/** Color de la frase que resume la comida. */
function lunchHeadlineTone(progress: DayLunchProgress): string {
  if (progress.overCountedMinutes > 0) return 'text-amber-800';
  if (progress.overWaivedMinutes > 0) return 'text-indigo-800';
  return 'text-muted-foreground';
}

function SegmentedBar<K extends string>({
  segments,
  colors,
  label,
}: {
  segments: ProgressSegment<K>[];
  colors: Record<K, string>;
  /** Lo que lee un lector de pantalla en lugar de la barra. */
  label: string;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className="mt-1.5 flex h-2.5 w-full gap-px overflow-hidden rounded-full bg-slate-200"
    >
      {segments.map((segment) => (
        <span
          key={segment.kind}
          // El ancho va por minutos; el mínimo deja ver un tramo de un par de minutos.
          style={{ flex: `${segment.minutes} 1 0%` }}
          className={cn('h-full min-w-1', colors[segment.kind])}
        />
      ))}
    </div>
  );
}

function Legend<K extends string>({
  items,
  colors,
}: {
  items: ProgressLegendItem<K>[];
  colors: Record<K, string>;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-700">
      {items.map((item) => (
        <li key={item.kind} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn('h-2 w-2 shrink-0 rounded-full', colors[item.kind])}
          />
          <span>
            {item.label} <span className="font-semibold tabular-nums">{item.value}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function DayProgressBars({
  work,
  lunch,
}: {
  work: DayWorkProgress | null;
  lunch: DayLunchProgress | null;
}) {
  if (!work && !lunch) return null;
  return (
    <div className="space-y-3 rounded-lg border bg-white px-3 py-2.5">
      {work && (
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <p className="text-xs text-muted-foreground">Jornada</p>
            <p className={cn('text-xs font-medium', workHeadlineTone(work))}>
              {workHeadline(work)}
            </p>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              <span className="text-base font-semibold text-foreground tabular-nums">
                {minutesLabel(work.workedMinutes)}
              </span>{' '}
              de {minutesLabel(work.requiredMinutes)}
            </p>
            <p className="text-sm font-medium text-slate-700 tabular-nums">{work.percent} %</p>
          </div>
          <SegmentedBar
            segments={work.segments}
            colors={WORK_COLORS}
            label={workAriaLabel(work)}
          />
          <Legend items={workLegend(work)} colors={WORK_COLORS} />
        </div>
      )}

      {lunch && (
        <div className={cn(work && 'border-t pt-2.5')}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <p className="text-xs text-muted-foreground">Comida</p>
            <p className={cn('text-xs font-medium', lunchHeadlineTone(lunch))}>
              {lunchHeadline(lunch)}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="text-base font-semibold text-foreground tabular-nums">
              {lunchMinutesLabel(lunch.takenMinutes)}
            </span>
            {lunch.allowedMinutes > 0 && ` de ${lunchMinutesLabel(lunch.allowedMinutes)}`}
          </p>
          <SegmentedBar
            segments={lunch.segments}
            colors={LUNCH_COLORS}
            label={lunchAriaLabel(lunch)}
          />
          <Legend items={lunchLegend(lunch)} colors={LUNCH_COLORS} />
        </div>
      )}
    </div>
  );
}
