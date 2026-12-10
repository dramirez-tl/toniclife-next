'use client';

// Piezas chicas que comparten las pantallas de Materia Prima: cómo se muestra
// una cantidad, una caducidad, el tipo de insumo, y el campo para capturar una
// cantidad en kilos/litros (se guarda en gramos/mililitros).

import type { ComponentType, ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import {
  KIND_LABELS,
  captureUnits,
  expiryInfo,
  formatDay,
  formatSigned,
  quantityParts,
  type ExpiryTone,
} from '@/lib/raw-materials';
import type { ExpiryStatus, RawMaterialKind, RawMaterialUnit } from '@/types/raw-materials';

/** Cantidad en su unidad base y, debajo, el equivalente en kg / L cuando pasa de mil. */
export function Qty({
  value,
  unit,
  className,
  muted = false,
}: {
  value: number;
  unit: RawMaterialUnit;
  className?: string;
  /** Para ceros y datos secundarios. */
  muted?: boolean;
}) {
  const { main, alt } = quantityParts(value, unit);
  return (
    <span className={cn('inline-flex flex-col items-end leading-tight whitespace-nowrap tabular-nums', className)}>
      <span className={cn('font-semibold', muted ? 'text-gray-400' : 'text-gray-900')}>{main}</span>
      {alt && <span className="text-xs text-gray-500">{alt}</span>}
    </span>
  );
}

/** Diferencia o movimiento con signo: verde entra, rojo sale. */
export function SignedQty({ value, unit }: { value: number; unit: RawMaterialUnit }) {
  return (
    <span
      className={cn(
        'font-semibold tabular-nums',
        value > 0 ? 'text-emerald-700' : value < 0 ? 'text-red-700' : 'text-gray-400',
      )}
    >
      {formatSigned(value, unit)}
    </span>
  );
}

const TONE_CLASS: Record<ExpiryTone, string> = {
  danger: 'bg-red-100 text-red-800',
  warning: 'bg-amber-100 text-amber-800',
  notice: 'bg-yellow-50 text-yellow-800',
  ok: 'bg-emerald-50 text-emerald-700',
  muted: 'bg-gray-100 text-gray-600',
};

/** Fecha de caducidad con su aviso (caducado, por caducar…). */
export function ExpiryBadge({
  date,
  status,
  days,
}: {
  date: string | null;
  status: ExpiryStatus;
  days?: number | null;
}) {
  if (!date || status === 'none') {
    return <span className="text-sm text-gray-400">Sin caducidad</span>;
  }
  const info = expiryInfo(status, days);
  return (
    <span className="inline-flex flex-col items-start gap-0.5 leading-tight">
      <span className="text-sm text-gray-900">{formatDay(date)}</span>
      {status !== 'ok' && (
        <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', TONE_CLASS[info.tone])}>
          {info.label}
        </span>
      )}
    </span>
  );
}

export function Pill({ tone, children }: { tone: ExpiryTone | 'info'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
        tone === 'info' ? 'bg-sky-100 text-sky-800' : TONE_CLASS[tone],
      )}
    >
      {children}
    </span>
  );
}

export function KindBadge({ kind }: { kind: RawMaterialKind }) {
  return (
    <span
      className={cn(
        'whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
        kind === 'packaging' ? 'bg-slate-100 text-slate-700' : 'bg-teal-50 text-teal-800',
      )}
    >
      {KIND_LABELS[kind]}
    </span>
  );
}

/** Clave en negritas y el nombre debajo. */
export function ItemCell({ code, name, extra }: { code: string; name: string; extra?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-semibold text-gray-900">{code}</span>
        {extra}
      </div>
      <p className="truncate text-sm text-gray-600" title={name}>
        {name}
      </p>
    </div>
  );
}

/**
 * Campo de cantidad con su unidad de captura. `value` es el texto tal cual lo
 * escribe el usuario; la conversión a unidad base la hace quien guarda
 * (toBase(parseAmount(value), factor)).
 */
export function QuantityField({
  id,
  unit,
  value,
  captureUnit,
  onValueChange,
  onCaptureUnitChange,
  disabled,
  invalid,
  placeholder = '0',
  className,
}: {
  id?: string;
  unit: RawMaterialUnit;
  value: string;
  /** kg, g, L, ml o pza. */
  captureUnit: string;
  onValueChange: (value: string) => void;
  onCaptureUnitChange: (captureUnit: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const units = captureUnits(unit);
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => onValueChange(e.target.value)}
        className="min-w-0 flex-1 text-right tabular-nums"
      />
      {units.length === 1 ? (
        <span className="w-[68px] shrink-0 text-sm text-gray-500">{units[0].value}</span>
      ) : (
        <Select value={captureUnit} onValueChange={onCaptureUnitChange} disabled={disabled}>
          <SelectTrigger aria-label="Unidad" className="w-[68px] shrink-0 px-2">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {units.map((u) => (
              <SelectItem key={u.value} value={u.value}>
                {u.value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

/** Tarjeta de un indicador. Con `onClick` funciona como filtro. */
export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
  active = false,
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon: ComponentType<{ className?: string }>;
  tone?: 'neutral' | 'danger' | 'warning' | 'ok';
  active?: boolean;
  onClick?: () => void;
}) {
  const toneClass = {
    neutral: { bg: 'bg-sky-100', icon: 'text-sky-700', value: 'text-gray-900' },
    danger: { bg: 'bg-red-100', icon: 'text-red-700', value: 'text-red-700' },
    warning: { bg: 'bg-amber-100', icon: 'text-amber-700', value: 'text-amber-700' },
    ok: { bg: 'bg-emerald-100', icon: 'text-emerald-700', value: 'text-emerald-700' },
  }[tone];
  const body = (
    <Card className={cn('h-full py-0 transition-shadow', active && 'ring-2 ring-primary', onClick && 'hover:shadow-md')}>
      {/* El valor va en su propio renglón, a todo el ancho: un importe largo no queda bajo el icono. */}
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm text-gray-600">{label}</p>
          <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', toneClass.bg)}>
            <Icon className={cn('h-5 w-5', toneClass.icon)} />
          </div>
        </div>
        <p className={cn('mt-1 text-2xl leading-tight font-bold tabular-nums [overflow-wrap:anywhere]', toneClass.value)}>
          {value}
        </p>
        {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      </CardContent>
    </Card>
  );
  if (!onClick) return body;
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="rounded-xl text-left active:scale-[0.99]">
      {body}
    </button>
  );
}
