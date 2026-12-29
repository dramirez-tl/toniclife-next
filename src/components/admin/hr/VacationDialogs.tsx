'use client';

// Vacaciones que lleva RRHH: confirmar el saldo de un periodo, registrar las
// vacaciones de una persona, imprimir la «Solicitud y constancia de vacaciones»
// y cancelar o rechazar una solicitud.
//
// Pedido de Sistemas (9-dic-2026): "los que son por vacaciones ya debemos poder
// gestionarlos aquí también". Se llevan como en el formato de papel: por periodo
// de aniversario («2027-2028»), con un saldo que RRHH confirma una vez (lo que le
// corresponde y lo que ya había disfrutado) y que después baja solo con cada
// solicitud autorizada.

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { apiErrorMessage } from '@/lib/api-error';
import {
  useCancelVacation,
  useRegisterVacation,
  useRejectVacation,
  useSaveVacationBalance,
  useVacationPrintData,
  useVacationQuote,
} from '@/hooks/useHR';
import { dateRangeLabel } from '@/lib/attendance/calendar';
import {
  balanceFormResult,
  businessDateOf,
  chargeablePeriods,
  daysLabel,
  formDays,
  formShortDate,
  formSlashDate,
  initialBalanceForm,
  longDate,
  periodOptionLabel,
  skippedLabel,
  vacationFormData,
  vacationFormError,
  type BalanceFormResult,
  type BalanceFormState,
  type VacationFormEmployeeType,
  type VacationFormState,
} from '@/lib/vacations';
import type {
  VacationPeriod,
  VacationPrintData,
  VacationRequest,
  VacationSummary,
} from '@/types/hr';

/** Lo que dice el servidor cuando aún no se aplica la migración de vacaciones. */
export const VACATIONS_UNAVAILABLE =
  'Las vacaciones por periodo todavía no están habilitadas en el servidor (falta aplicar la migración 233). Avisa a Sistemas.';

const REASON_MIN = 5;

// ---------------------------------------------------------------------------
// Saldo de un periodo
// ---------------------------------------------------------------------------

export interface VacationBalanceTarget {
  employeeId: string;
  employeeName?: string | null;
  period: VacationPeriod;
}

/**
 * Los números del saldo; los usa el diálogo del saldo y el de registrar. RRHH
 * escribe el total del periodo y cuántos días le quedan por disfrutar; lo tomado
 * antes de llevarlo en el sistema se calcula (ver `balanceFormResult`).
 */
function BalanceFields({
  form,
  onChange,
  period,
  idPrefix,
  remainingHint,
}: {
  form: BalanceFormState;
  onChange: (patch: Partial<BalanceFormState>) => void;
  period: VacationPeriod;
  idPrefix: string;
  /** Qué significa «le quedan» en ese diálogo. */
  remainingHint: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-entitled`}>Total de días</Label>
        <Input
          id={`${idPrefix}-entitled`}
          inputMode="decimal"
          value={form.entitledDays}
          onChange={(event) => onChange({ entitledDays: event.target.value })}
        />
        <p className="text-xs text-muted-foreground">
          Los que le da el periodo. La tabla da {daysLabel(period.ruleDays)} a los{' '}
          {period.yearsOfService} {period.yearsOfService === 1 ? 'año' : 'años'}.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-remaining`}>Le quedan por disfrutar</Label>
        <Input
          id={`${idPrefix}-remaining`}
          inputMode="decimal"
          placeholder="0"
          value={form.remainingDays}
          onChange={(event) => onChange({ remainingDays: event.target.value })}
        />
        <p className="text-xs text-muted-foreground">{remainingHint}</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-additional`}>Adicionales</Label>
        <Input
          id={`${idPrefix}-additional`}
          inputMode="decimal"
          placeholder="0"
          value={form.additionalDays}
          onChange={(event) => onChange({ additionalDays: event.target.value })}
        />
        <p className="text-xs text-muted-foreground">
          Por convenio o premio; se suman al total. Opcional.
        </p>
      </div>
    </div>
  );
}

/** La resta completa, para que se vea de dónde sale lo que le queda. */
function BalanceBreakdown({ result }: { result: BalanceFormResult }) {
  const rows: { label: string; note?: string; value: string }[] = [
    {
      label: 'Total del periodo',
      note:
        result.additionalDays > 0
          ? `${result.entitledDays} + ${result.additionalDays} adicionales`
          : undefined,
      value: daysLabel(result.totalDays),
    },
    ...(result.requestDays > 0
      ? [
          {
            label: 'Vacaciones registradas en el sistema',
            value: `− ${daysLabel(result.requestDays)}`,
          },
        ]
      : []),
    {
      label: 'Tomados antes de llevarlo en el sistema',
      note: 'se calcula solo',
      value: `− ${daysLabel(result.openingUsedDays)}`,
    },
  ];
  return (
    <dl className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-3 py-0.5">
          <dt>
            {row.label}
            {row.note && <span className="ml-1 text-xs text-emerald-800">({row.note})</span>}
          </dt>
          <dd className="whitespace-nowrap tabular-nums">{row.value}</dd>
        </div>
      ))}
      <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-emerald-200 pt-1.5 font-semibold">
        <dt>Le quedan por disfrutar</dt>
        <dd className="whitespace-nowrap tabular-nums">{daysLabel(result.availableDays)}</dd>
      </div>
    </dl>
  );
}

export function VacationBalanceDialog({
  target,
  onClose,
}: {
  target: VacationBalanceTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {target && (
          <BalanceForm
            key={`${target.employeeId}-${target.period.periodYear}`}
            target={target}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BalanceForm({ target, onClose }: { target: VacationBalanceTarget; onClose: () => void }) {
  const { period } = target;
  const [form, setForm] = useState<BalanceFormState>(() => initialBalanceForm(period));
  const [touched, setTouched] = useState(false);
  const save = useSaveVacationBalance();
  const result = balanceFormResult(form, period.requestDays);

  const submit = async () => {
    setTouched(true);
    if (result.error) return;
    try {
      await save.mutateAsync({
        employeeId: target.employeeId,
        periodYear: period.periodYear,
        input: {
          entitledDays: result.entitledDays,
          additionalDays: result.additionalDays,
          openingUsedDays: result.openingUsedDays,
          notes: form.notes.trim() || undefined,
        },
      });
      toast.success(`Saldo ${period.label} guardado`, {
        description: `Le quedan ${daysLabel(result.availableDays)} por disfrutar.`,
      });
      onClose();
    } catch (err) {
      toast.error(
        apiErrorMessage(err, 'No se pudo guardar el saldo.', {
          unavailable: VACATIONS_UNAVAILABLE,
        }),
      );
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {period.stored ? 'Corregir' : 'Confirmar'} el saldo {period.label}
        </DialogTitle>
        <DialogDescription>
          {target.employeeName ? `${target.employeeName}. ` : ''}
          Periodo {dateRangeLabel(period.startDate, period.endDate)}.
        </DialogDescription>
      </DialogHeader>

      <BalanceFields
        form={form}
        onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
        period={period}
        idPrefix="balance"
        remainingHint={
          period.requestDays > 0
            ? `Hoy, ya descontados los ${daysLabel(period.requestDays)} de vacaciones registrados en el sistema.`
            : 'Los que todavía no toma de este periodo.'
        }
      />

      {/* Un número que no cuadra se avisa al momento; uno que falta, al guardar. */}
      {result.error ? (
        (touched || !result.incomplete) && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {result.error}
          </p>
        )
      ) : (
        <BalanceBreakdown result={result} />
      )}

      <div className="space-y-1.5">
        <Label htmlFor="balance-notes">Nota (opcional)</Label>
        <Textarea
          id="balance-notes"
          rows={2}
          maxLength={500}
          value={form.notes}
          onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
          placeholder="Ej.: saldo tomado del control de RRHH al 9-dic-2026"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
          Cerrar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Guardar saldo
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Registrar vacaciones
// ---------------------------------------------------------------------------

export function RegisterVacationDialog({
  open,
  onOpenChange,
  employeeName,
  summary,
  onRegistered,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeName?: string | null;
  summary: VacationSummary;
  /** Para ofrecer el formato en cuanto se guarda. */
  onRegistered?: (request: VacationRequest) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Registrar vacaciones</DialogTitle>
          <DialogDescription>
            {employeeName ? `De ${employeeName}. ` : ''}
            El sistema cuenta los días laborables de su horario y descuenta el saldo del periodo.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <RegisterForm
            summary={summary}
            onDone={(request) => {
              onOpenChange(false);
              if (request) onRegistered?.(request);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RegisterForm({
  summary,
  onDone,
}: {
  summary: VacationSummary;
  onDone: (request: VacationRequest | null) => void;
}) {
  const employeeId = summary.employee.id;
  const periods = useMemo(() => chargeablePeriods(summary.periods), [summary.periods]);
  const [form, setForm] = useState<VacationFormState>(() => ({
    startDate: '',
    endDate: '',
    periodYear:
      summary.suggestedPeriodYear !== null &&
      periods.some((p) => p.periodYear === summary.suggestedPeriodYear)
        ? String(summary.suggestedPeriodYear)
        : periods[0]
          ? String(periods[0].periodYear)
          : '',
    days: '',
    returnDate: '',
    approved: true,
    authorizedByName: '',
    comments: '',
  }));
  const [adjust, setAdjust] = useState(false);
  const [touched, setTouched] = useState(false);
  const register = useRegisterVacation();

  const set = (patch: Partial<VacationFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const period = periods.find((p) => String(p.periodYear) === form.periodYear) ?? null;
  // El saldo del periodo elegido, si todavía no está confirmado, se captura aquí.
  const [balances, setBalances] = useState<Record<number, BalanceFormState>>({});
  const balanceForm = period && !period.stored
    ? (balances[period.periodYear] ?? initialBalanceForm(period))
    : null;
  const balanceResult = balanceForm ? balanceFormResult(balanceForm, 0) : null;
  const available = period
    ? period.stored
      ? period.availableDays
      : (balanceResult?.availableDays ?? null)
    : null;

  const quoteQuery = useVacationQuote(employeeId, form.startDate, form.endDate);
  // Solo vale la cuenta de las fechas que están escritas ahora.
  const quote =
    quoteQuery.data &&
    quoteQuery.data.startDate === form.startDate &&
    quoteQuery.data.endDate === form.endDate
      ? quoteQuery.data
      : null;
  const counting = !!form.startDate && !!form.endDate && !quote && quoteQuery.isFetching;

  const override = /^\d{1,3}$/.test(form.days.trim()) ? Number(form.days) : null;
  const days = override ?? quote?.days ?? 0;
  const returnDate = form.returnDate || quote?.returnDate || '';

  const quoteError =
    !quote && quoteQuery.isError && form.startDate && form.endDate && form.startDate <= form.endDate
      ? apiErrorMessage(quoteQuery.error, 'No se pudieron contar los días de esas fechas.')
      : null;
  const error =
    quoteError ??
    vacationFormError({
      form,
      quote,
      period,
      available,
      balanceError: balanceResult?.error ?? null,
    });

  const changeStart = (startDate: string) => {
    set({ startDate, endDate: !form.endDate || form.endDate < startDate ? startDate : form.endDate });
  };

  const submit = async () => {
    setTouched(true);
    if (error || !period || !quote) return;
    try {
      const request = await register.mutateAsync({
        employeeId,
        input: {
          startDate: form.startDate,
          endDate: form.endDate,
          periodYear: period.periodYear,
          days: override !== null && override !== quote.days ? override : undefined,
          returnDate:
            form.returnDate && form.returnDate !== quote.returnDate ? form.returnDate : undefined,
          approved: form.approved,
          authorizedByName: form.authorizedByName.trim() || undefined,
          comments: form.comments.trim() || undefined,
          balance:
            !period.stored && balanceResult
              ? {
                  entitledDays: balanceResult.entitledDays,
                  additionalDays: balanceResult.additionalDays,
                  openingUsedDays: balanceResult.openingUsedDays,
                }
              : undefined,
        },
      });
      toast.success(`Vacaciones ${request.number ?? ''} registradas`.replace('  ', ' '), {
        description: `${dateRangeLabel(request.startDate, request.endDate)} · ${daysLabel(request.days)}${
          request.status === 'pending' ? ' · pendiente de firma' : ''
        }`,
      });
      onDone(request);
    } catch (err) {
      toast.error(
        apiErrorMessage(err, 'No se pudieron registrar las vacaciones.', {
          unavailable: VACATIONS_UNAVAILABLE,
        }),
      );
    }
  };

  if (periods.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-700">
          No hay ningún periodo al que cargar vacaciones: falta la fecha de ingreso en el
          expediente.
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onDone(null)}>
            Cerrar
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {/* Fechas */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="vacation-start">A partir de</Label>
          <Input
            id="vacation-start"
            type="date"
            value={form.startDate}
            onChange={(event) => changeStart(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="vacation-end">Hasta (incluido)</Label>
          <Input
            id="vacation-end"
            type="date"
            min={form.startDate || undefined}
            value={form.endDate}
            onChange={(event) => set({ endDate: event.target.value })}
          />
        </div>
      </div>

      {/* Lo que contó el sistema */}
      {counting && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Contando los días…
        </p>
      )}
      {quote && (
        <div
          className={cn(
            'rounded-lg border px-3 py-2 text-sm',
            quote.conflict
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-indigo-200 bg-indigo-50 text-indigo-950',
          )}
        >
          {quote.conflict ? (
            <p>{quote.conflict.message}</p>
          ) : (
            <>
              <p>
                Se descuentan <span className="font-semibold">{daysLabel(days)}</span>
                {override !== null && override !== quote.days
                  ? ` (ajustado; el sistema contó ${quote.days})`
                  : ''}
                {returnDate ? `. Regresa a laborar el ${longDate(returnDate)}.` : '.'}
              </p>
              {skippedLabel(quote) && (
                <p className="mt-0.5 text-xs text-indigo-800">{skippedLabel(quote)}</p>
              )}
              {quote.basis === 'default' && (
                <p className="mt-0.5 text-xs text-indigo-800">
                  No tiene horario asignado: se contó de lunes a sábado.
                </p>
              )}
              {quote.holidaysMissing && (
                <p className="mt-0.5 text-xs font-medium text-amber-800">
                  Faltan por cargar los días festivos de{' '}
                  {quote.holidaysMissingYears?.join(' y ') || form.endDate.slice(0, 4)}: solo se
                  descontaron los que se repiten cada año. Se cargan en RRHH › Vacaciones › Días
                  festivos.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Ajuste manual */}
      {adjust ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="vacation-days">Días a descontar</Label>
            <Input
              id="vacation-days"
              inputMode="numeric"
              placeholder={quote ? String(quote.days) : ''}
              value={form.days}
              onChange={(event) => set({ days: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vacation-return">Regresa a laborar el</Label>
            <Input
              id="vacation-return"
              type="date"
              min={form.endDate || undefined}
              value={form.returnDate || quote?.returnDate || ''}
              onChange={(event) => set({ returnDate: event.target.value })}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="text-xs font-medium text-[#0A4B94] underline-offset-2 hover:underline"
          onClick={() => setAdjust(true)}
        >
          Ajustar los días o la fecha de regreso
        </button>
      )}

      {/* Periodo */}
      <div className="space-y-1.5">
        <Label htmlFor="vacation-period">Correspondiente al periodo</Label>
        <Select value={form.periodYear} onValueChange={(value) => set({ periodYear: value })}>
          <SelectTrigger id="vacation-period" className="w-full">
            <SelectValue placeholder="Elige el periodo" />
          </SelectTrigger>
          <SelectContent>
            {periods.map((p) => (
              <SelectItem key={p.periodYear} value={String(p.periodYear)}>
                {periodOptionLabel(p)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {period && balanceForm && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-3">
          <p className="text-sm font-medium text-amber-950">
            El periodo {period.label} aún no tiene saldo confirmado. Confírmalo aquí:
          </p>
          <BalanceFields
            form={balanceForm}
            onChange={(patch) =>
              setBalances((prev) => ({
                ...prev,
                [period.periodYear]: { ...balanceForm, ...patch },
              }))
            }
            period={period}
            idPrefix="vacation-balance"
            remainingHint="Sin contar las vacaciones que estás registrando."
          />
          {balanceResult && !balanceResult.error && balanceResult.openingUsedDays > 0 && (
            <p className="text-xs text-amber-950">
              Quedará guardado que ya había tomado {daysLabel(balanceResult.openingUsedDays)} de
              este periodo antes de llevarlo en el sistema.
            </p>
          )}
        </div>
      )}

      {period && available !== null && quote && !quote.conflict && days > 0 && (
        <p className="text-sm text-slate-700">
          Saldo del periodo {period.label} después de estas vacaciones:{' '}
          <span className={cn('font-semibold', available - days < 0 && 'text-red-700')}>
            {daysLabel(Math.round((available - days) * 10) / 10)}
          </span>
          {form.approved ? '' : ' (al autorizarla)'}.
        </p>
      )}

      {/* Autorizada o pendiente de firma */}
      <div className="flex items-start justify-between gap-3 rounded-lg border bg-slate-50/60 px-3 py-2">
        <div>
          <Label htmlFor="vacation-approved" className="text-sm">
            Ya está autorizada
          </Label>
          <p className="text-xs text-muted-foreground">
            Apágalo si todavía falta la firma: queda pendiente y no descuenta hasta autorizarla.
          </p>
        </div>
        <Switch
          id="vacation-approved"
          checked={form.approved}
          onCheckedChange={(checked) => set({ approved: checked })}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="vacation-authorized">Quién la autorizó (opcional)</Label>
        <Input
          id="vacation-authorized"
          maxLength={150}
          value={form.authorizedByName}
          onChange={(event) => set({ authorizedByName: event.target.value })}
          placeholder="Jefe de área que firma el formato"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="vacation-comments">Observaciones (opcional)</Label>
        <Textarea
          id="vacation-comments"
          rows={2}
          maxLength={500}
          value={form.comments}
          onChange={(event) => set({ comments: event.target.value })}
        />
      </div>

      {touched && error && !quote?.conflict && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={register.isPending}
          onClick={() => onDone(null)}
        >
          Cerrar
        </Button>
        <Button type="submit" disabled={register.isPending}>
          {register.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Registrar vacaciones
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Formato para firma («Solicitud y constancia de vacaciones»)
// ---------------------------------------------------------------------------

const DIVISION_KEY = 'tl.rrhh.vacaciones.direccion';
const TYPE_KEY = 'tl.rrhh.vacaciones.tipo';

function remembered(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function remember(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Navegador sin almacenamiento: solo no se recuerda.
  }
}

const EMPLOYEE_TYPES: { value: VacationFormEmployeeType | ''; label: string }[] = [
  { value: 'confianza', label: 'Confianza' },
  { value: 'sindicalizado', label: 'Sindicalizado' },
  { value: '', label: 'En blanco' },
];

export function VacationFormDialog({
  requestId,
  onClose,
}: {
  requestId: string | null;
  onClose: () => void;
}) {
  const { data, isError, isFetching, error, refetch } = useVacationPrintData(requestId);

  return (
    <Dialog open={!!requestId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Solicitud y constancia de vacaciones</DialogTitle>
          <DialogDescription>
            El mismo formato de papel, ya lleno, para firma del trabajador y de su jefe.
          </DialogDescription>
        </DialogHeader>
        {!data || data.request.id !== requestId ? (
          <div className="py-8 text-center">
            {isError ? (
              <>
                <p className="text-sm font-medium">
                  {apiErrorMessage(error, 'No se pudieron cargar los datos del formato.', {
                    unavailable: VACATIONS_UNAVAILABLE,
                  })}
                </p>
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
              </>
            ) : (
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
            )}
          </div>
        ) : (
          <PrintForm key={data.request.id} print={data} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PrintForm({ print, onClose }: { print: VacationPrintData; onClose: () => void }) {
  const { request, employee, period } = print;
  const [division, setDivision] = useState(() => remembered(DIVISION_KEY));
  const [residence, setResidence] = useState('');
  const [employeeType, setEmployeeType] = useState<VacationFormEmployeeType | ''>(() => {
    const saved = remembered(TYPE_KEY);
    return saved === 'confianza' || saved === 'sindicalizado' ? saved : '';
  });
  const [requestDate, setRequestDate] = useState(() => businessDateOf(request.createdAt));
  const [twoCopies, setTwoCopies] = useState(false);
  const [busy, setBusy] = useState<'open' | 'download' | null>(null);

  const formData = () => {
    remember(DIVISION_KEY, division.trim());
    remember(TYPE_KEY, employeeType);
    return vacationFormData(print, {
      division,
      residence,
      employeeType: employeeType || null,
      requestDate,
      copies: twoCopies ? 2 : 1,
    });
  };

  const run = async (mode: 'open' | 'download') => {
    setBusy(mode);
    try {
      const pdf = await import('@/lib/generate-vacation-form-pdf');
      if (mode === 'download') {
        await pdf.downloadVacationFormPdf(formData());
        toast.success('Formato descargado');
      } else {
        const result = await pdf.openVacationFormPdf(formData());
        if (result === 'downloaded') {
          toast.info('El navegador bloqueó la pestaña nueva: el formato se descargó.');
        }
      }
    } catch {
      toast.error('No se pudo armar el formato. Intenta de nuevo.');
    } finally {
      setBusy(null);
    }
  };

  const inactive = request.status === 'cancelled' || request.status === 'rejected';

  return (
    <div className="space-y-4">
      {/* Lo que ya va lleno */}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border bg-slate-50/60 px-3 py-3 text-sm sm:grid-cols-3">
        {(
          [
            ['Empleado', employee.formName ?? employee.name ?? '—'],
            ['No. empleado', employee.number ?? '—'],
            ['Fecha de ingreso', formShortDate(employee.hireDate) || '—'],
            ['Departamento', employee.departmentName ?? '—'],
            ['Puesto', employee.jobPositionName ?? '—'],
            ['Folio', request.number ?? '—'],
            ['A partir de', formSlashDate(request.startDate)],
            ['Hasta', formSlashDate(request.endDate)],
            ['Número de días', formDays(request.days)],
            ['Periodo', period?.label ?? request.periodLabel ?? '—'],
            ['Días pendientes', period ? formDays(period.remainingDays) : '—'],
            ['Regresa', request.returnDate ? longDate(request.returnDate) : '—'],
          ] as const
        ).map(([term, value]) => (
          <div key={term} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{term}</dt>
            <dd className="font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>

      {inactive && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          Esta solicitud está {request.status === 'cancelled' ? 'cancelada' : 'rechazada'}: el
          formato ya no ampara vacaciones.
        </p>
      )}
      {request.status === 'pending' && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Está pendiente de firma. Cuando regrese firmada, márcala como autorizada para que descuente
          del saldo.
        </p>
      )}

      {/* Lo que el expediente no tiene */}
      <div className="space-y-3">
        <p className="text-sm font-medium">Datos que se escriben aquí</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="print-division">Dirección</Label>
            <Input
              id="print-division"
              maxLength={60}
              value={division}
              onChange={(event) => setDivision(event.target.value)}
              placeholder="Ej.: Corporativo"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="print-residence">Lugar de residencia</Label>
            <Input
              id="print-residence"
              maxLength={60}
              value={residence}
              onChange={(event) => setResidence(event.target.value)}
              placeholder="Ej.: Irapuato, Guanajuato"
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Tipo de empleado</legend>
            <div className="flex flex-wrap gap-2">
              {EMPLOYEE_TYPES.map((option) => {
                const active = employeeType === option.value;
                return (
                  <button
                    key={option.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setEmployeeType(option.value)}
                    className={cn(
                      'rounded-md border px-2.5 py-1.5 text-sm transition-colors',
                      'focus-visible:ring-2 focus-visible:ring-[#0A4B94] focus-visible:ring-offset-1 focus-visible:outline-none',
                      active
                        ? 'border-[#0A4B94] bg-blue-50 font-medium ring-1 ring-[#0A4B94]'
                        : 'bg-white hover:bg-slate-50',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="print-date">Fecha de solicitud</Label>
            <Input
              id="print-date"
              type="date"
              value={requestDate}
              onChange={(event) => setRequestDate(event.target.value)}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="print-copies"
            checked={twoCopies}
            onCheckedChange={(checked) => setTwoCopies(checked === true)}
          />
          <Label htmlFor="print-copies" className="text-sm font-normal">
            Dos copias, cada una en su hoja (una para el expediente)
          </Label>
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy !== null} onClick={onClose}>
          Cerrar
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy !== null}
          onClick={() => void run('download')}
        >
          {busy === 'download' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Descargar PDF
        </Button>
        <Button type="button" disabled={busy !== null} onClick={() => void run('open')}>
          {busy === 'open' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Abrir para imprimir
        </Button>
      </DialogFooter>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cancelar o rechazar una solicitud
// ---------------------------------------------------------------------------

export interface VacationReasonTarget {
  id: string;
  mode: 'cancel' | 'reject';
  /** Folio VAC-AAAA-NNNNNN. */
  number: string | null;
  /** 'del 14/12/2026 al 18/12/2026 · 5 días'. */
  description: string;
  /** true = ya estaba autorizada: cancelar devuelve los días al saldo. */
  approved: boolean;
}

export function VacationReasonDialog({
  target,
  onClose,
}: {
  target: VacationReasonTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {target && (
          <ReasonForm key={`${target.mode}-${target.id}`} target={target} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReasonForm({ target, onClose }: { target: VacationReasonTarget; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const cancel = useCancelVacation();
  const reject = useRejectVacation();
  const isCancel = target.mode === 'cancel';
  const pending = cancel.isPending || reject.isPending;
  const valid = reason.trim().length >= REASON_MIN;

  const submit = async () => {
    setTouched(true);
    if (!valid) return;
    try {
      if (isCancel) await cancel.mutateAsync({ id: target.id, reason: reason.trim() });
      else await reject.mutateAsync({ id: target.id, reason: reason.trim() });
      toast.success(
        `Solicitud ${target.number ?? ''} ${isCancel ? 'cancelada' : 'rechazada'}`.replace('  ', ' '),
        isCancel && target.approved
          ? { description: 'Los días volvieron al saldo del periodo.' }
          : undefined,
      );
      onClose();
    } catch (err) {
      toast.error(
        apiErrorMessage(
          err,
          isCancel ? 'No se pudo cancelar la solicitud.' : 'No se pudo rechazar la solicitud.',
          { unavailable: VACATIONS_UNAVAILABLE },
        ),
      );
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{isCancel ? 'Cancelar vacaciones' : 'Rechazar solicitud'}</DialogTitle>
        <DialogDescription>
          {[target.number, target.description].filter(Boolean).join(' · ')}
        </DialogDescription>
      </DialogHeader>
      <p className="text-sm text-slate-700">
        {isCancel
          ? target.approved
            ? 'La solicitud no se borra: queda cancelada con tu nombre y el motivo, los días regresan al saldo y esos días vuelven a contarse en la asistencia.'
            : 'La solicitud no se borra: queda cancelada con tu nombre y el motivo.'
          : 'La solicitud queda rechazada con el motivo y no descuenta días.'}
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="vacation-reason">
          {isCancel ? 'Motivo de la cancelación' : 'Motivo del rechazo'}
        </Label>
        <Textarea
          id="vacation-reason"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={
            isCancel ? 'Ej.: se pospusieron para enero' : 'Ej.: cierre de inventario esa semana'
          }
          aria-invalid={touched && !valid}
        />
        {touched && !valid && (
          <p role="alert" className="text-sm font-medium text-red-700">
            Escribe el motivo (al menos {REASON_MIN} letras).
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Cerrar
        </Button>
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isCancel ? 'Cancelar vacaciones' : 'Rechazar'}
        </Button>
      </DialogFooter>
    </form>
  );
}
