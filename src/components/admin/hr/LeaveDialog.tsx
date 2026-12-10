'use client';

// Permisos de RRHH sobre la asistencia: dar uno y cancelarlo.
//
// Pedido de Sistemas (9-dic-2026): "esos permisos debe poder RRHH darlos desde
// aquí". RRHH captura un permiso YA autorizado (el papel lo firman el trabajador
// y su jefe de área); por eso no hay bandeja de pendientes: queda aprobado al
// guardar y, si fue un error, se cancela con su motivo (nunca se borra).
//
// Dos clases, y la pantalla las separa porque se leen distinto en el calendario:
//  - Ajuste de horario: la persona SÍ asiste. El permiso deja sin contar el
//    retardo, la salida anticipada o el tiempo fuera de ese día. Las checadas no
//    se tocan.
//  - Día completo: no asiste. El día se lee «Permiso» y no como falta.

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
import { useCancelLeave, useCreateLeave, useLeaveTypes } from '@/hooks/useHR';
import { dateRangeLabel, longDayLabel } from '@/lib/attendance/calendar';
import {
  LEAVE_REASON_MIN,
  LEAVE_SCOPE_HINTS,
  LEAVE_SCOPE_LABELS,
  initialLeaveForm,
  leaveDayCount,
  leaveEffects,
  leaveFormError,
  leavePreview,
  toCreateLeaveInput,
  type LeaveFormState,
} from '@/lib/attendance/leaves';
import type { AttendanceCalendarDay, LeaveScope, LeaveType } from '@/types/hr';

/** Lo que dice el servidor cuando la tabla de permisos todavía no existe. */
const UNAVAILABLE =
  'Los permisos todavía no están habilitados en el servidor (falta aplicar la migración 232). Avisa a Sistemas.';

const SCOPES: LeaveScope[] = ['hours', 'day'];

interface LeaveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeId: string;
  /** Para el título: a quién se le da el permiso. */
  employeeName?: string | null;
  /** El día sobre el que se abrió (null = sin día elegido). */
  day: AttendanceCalendarDay | null;
  /** Fecha con la que abre si no hay día elegido ('YYYY-MM-DD'). */
  date: string;
  /** Los días del mes a la vista: para decir qué va a dejar de contarse. */
  calendarDays: readonly AttendanceCalendarDay[];
}

export function LeaveDialog({
  open,
  onOpenChange,
  employeeId,
  employeeName,
  day,
  date,
  calendarDays,
}: LeaveDialogProps) {
  const { data: types, isError, isFetching, refetch } = useLeaveTypes(open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Dar permiso</DialogTitle>
          <DialogDescription>
            {employeeName ? `A ${employeeName}. ` : ''}
            Se captura un permiso ya autorizado: queda aplicado al guardar.
          </DialogDescription>
        </DialogHeader>

        {!types ? (
          <div className="py-8 text-center">
            {isError ? (
              <>
                <p className="text-sm font-medium">No se pudo cargar la lista de permisos.</p>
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
          open && (
            <LeaveForm
              // Cada vez que se abre sobre otro día, empieza limpio.
              key={day?.date ?? date}
              types={types}
              employeeId={employeeId}
              day={day}
              date={date}
              calendarDays={calendarDays}
              onDone={() => onOpenChange(false)}
            />
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

function LeaveForm({
  types,
  employeeId,
  day,
  date,
  calendarDays,
  onDone,
}: {
  types: LeaveType[];
  employeeId: string;
  day: AttendanceCalendarDay | null;
  date: string;
  calendarDays: readonly AttendanceCalendarDay[];
  onDone: () => void;
}) {
  const [form, setForm] = useState<LeaveFormState>(() => initialLeaveForm(day, date, types));
  const [touched, setTouched] = useState(false);
  const create = useCreateLeave();

  const scopeTypes = useMemo(() => types.filter((t) => t.scope === form.scope), [types, form.scope]);
  const type = scopeTypes.find((t) => t.code === form.type) ?? null;
  const error = leaveFormError(form, type);

  const set = (patch: Partial<LeaveFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const changeScope = (scope: LeaveScope) => {
    if (scope === form.scope) return;
    // Al cambiar de clase el tipo anterior ya no aplica: se propone el primero.
    const first = types.find((t) => t.scope === scope) ?? null;
    set({
      scope,
      type: first?.code ?? '',
      withPay: first?.withPay ?? true,
      endDate: form.startDate,
    });
  };

  const changeType = (code: string) => {
    const next = types.find((t) => t.code === code) ?? null;
    set({ type: code, withPay: next?.withPay ?? true });
  };

  const changeStart = (startDate: string) => {
    // La fecha final nunca queda antes de la inicial.
    set({
      startDate,
      endDate: form.scope === 'hours' || form.endDate < startDate ? startDate : form.endDate,
    });
  };

  const effects = leaveEffects(type, form);
  const previewDay = calendarDays.find((d) => d.date === form.startDate) ?? null;
  const preview = form.scope === 'hours' && type ? leavePreview(effects, previewDay) : null;
  const dayCount = form.scope === 'day' ? leaveDayCount(form.startDate, form.endDate) : 0;

  const submit = async () => {
    setTouched(true);
    if (error || !type) return;
    try {
      const leave = await create.mutateAsync(toCreateLeaveInput(employeeId, form, type));
      toast.success(`Permiso ${leave.number} registrado`, {
        description: `${leave.typeLabel} · ${dateRangeLabel(leave.startDate, leave.endDate)}`,
      });
      onDone();
    } catch (err) {
      toast.error(
        apiErrorMessage(err, 'No se pudo registrar el permiso.', { unavailable: UNAVAILABLE }),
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
      {/* Clase de permiso */}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">¿Qué se le autoriza?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {SCOPES.map((scope) => {
            const active = form.scope === scope;
            return (
              <button
                key={scope}
                type="button"
                aria-pressed={active}
                onClick={() => changeScope(scope)}
                className={cn(
                  'rounded-lg border px-3 py-2 text-left transition-colors',
                  'focus-visible:ring-2 focus-visible:ring-[#0A4B94] focus-visible:ring-offset-1 focus-visible:outline-none',
                  active
                    ? 'border-[#0A4B94] bg-blue-50 ring-1 ring-[#0A4B94]'
                    : 'bg-white hover:bg-slate-50',
                )}
              >
                <span className="block text-sm font-semibold">{LEAVE_SCOPE_LABELS[scope]}</span>
                <span className="block text-xs text-muted-foreground">
                  {LEAVE_SCOPE_HINTS[scope]}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Tipo */}
      <div className="space-y-1.5">
        <Label htmlFor="leave-type">Tipo de permiso</Label>
        <Select value={form.type} onValueChange={changeType}>
          <SelectTrigger id="leave-type" className="w-full">
            <SelectValue placeholder="Elige el tipo" />
          </SelectTrigger>
          <SelectContent>
            {scopeTypes.map((t) => (
              <SelectItem key={t.code} value={t.code}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {type && <p className="text-xs text-muted-foreground">{type.description}</p>}
      </div>

      {/* Fechas */}
      {form.scope === 'hours' ? (
        <div className="space-y-1.5">
          <Label htmlFor="leave-date">Día del permiso</Label>
          <Input
            id="leave-date"
            type="date"
            value={form.startDate}
            onChange={(event) => changeStart(event.target.value)}
            className="sm:max-w-[12rem]"
          />
          {form.startDate && (
            <p className="text-xs text-muted-foreground">{longDayLabel(form.startDate)}</p>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="leave-start">Desde</Label>
              <Input
                id="leave-start"
                type="date"
                value={form.startDate}
                onChange={(event) => changeStart(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="leave-end">Hasta (incluido)</Label>
              <Input
                id="leave-end"
                type="date"
                min={form.startDate || undefined}
                value={form.endDate}
                onChange={(event) => set({ endDate: event.target.value })}
              />
            </div>
          </div>
          {dayCount > 0 && (
            <p className="text-xs text-muted-foreground">
              {dayCount === 1 ? '1 día natural' : `${dayCount} días naturales`}. Sus días de
              descanso y los festivos se siguen leyendo como tales.
            </p>
          )}
        </div>
      )}

      {/* Qué deja de contarse (solo «otro ajuste de horario») */}
      {type?.scope === 'hours' && type.customEffects && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Ese día no se le cuenta</legend>
          {(
            [
              ['waiveLate', 'El retardo (llegó después de su hora)'],
              ['waiveBreak', 'El tiempo fuera de más (comida larga o salida a media jornada)'],
              ['waiveEarlyLeave', 'La salida anticipada (se fue antes de su hora)'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="flex items-center gap-2">
              <Checkbox
                id={`leave-${key}`}
                checked={form[key]}
                onCheckedChange={(checked) => set({ [key]: checked === true })}
              />
              <Label htmlFor={`leave-${key}`} className="text-sm font-normal">
                {label}
              </Label>
            </div>
          ))}
        </fieldset>
      )}

      {/* Con goce de sueldo (solo día completo) */}
      {form.scope === 'day' && (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-slate-50/60 px-3 py-2">
          <div>
            <Label htmlFor="leave-pay" className="text-sm">
              Con goce de sueldo
            </Label>
            <p className="text-xs text-muted-foreground">
              Es informativo: la nómina se sigue calculando en Aspel NOI.
            </p>
          </div>
          <Switch
            id="leave-pay"
            checked={form.withPay}
            onCheckedChange={(checked) => set({ withPay: checked })}
          />
        </div>
      )}

      {/* Qué va a cambiar en el día */}
      {preview && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
          {preview.lines.length > 0 ? (
            <>
              <p className="text-xs font-medium text-indigo-800">Ese día deja de contarse</p>
              <dl className="mt-1 space-y-0.5">
                {preview.lines.map(({ label, value }) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd className="font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-1 text-xs text-indigo-800">Sus checadas quedan como están.</p>
            </>
          ) : (
            <p className="text-xs">{preview.note}</p>
          )}
        </div>
      )}

      {/* Motivo y quién autorizó */}
      <div className="space-y-1.5">
        <Label htmlFor="leave-reason">Motivo</Label>
        <Textarea
          id="leave-reason"
          rows={2}
          maxLength={500}
          value={form.reason}
          onChange={(event) => set({ reason: event.target.value })}
          placeholder="Ej.: cita en el Seguro a las 17:00; repone el retardo con su hora de comida…"
          aria-invalid={touched && form.reason.trim().length < LEAVE_REASON_MIN}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="leave-authorized">Quién lo autorizó (opcional)</Label>
        <Input
          id="leave-authorized"
          maxLength={150}
          value={form.authorizedByName}
          onChange={(event) => set({ authorizedByName: event.target.value })}
          placeholder="Jefe de área que firmó el permiso"
        />
      </div>

      {touched && error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={create.isPending} onClick={onDone}>
          Cerrar
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Guardar permiso
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Cancelar un permiso
// ---------------------------------------------------------------------------

export interface CancelLeaveTarget {
  id: string;
  /** Folio PER-AAAA-NNNNNN. */
  number: string | null;
  typeLabel: string;
  /** 'del 08/12/2026 al 09/12/2026' o un solo día; '' si no se sabe. */
  dates?: string;
}

/**
 * Cancela un permiso con su motivo. El permiso no se borra: queda cancelado con
 * quién y por qué, y el día vuelve a leerse como estaba (retardo, falta…).
 */
export function CancelLeaveDialog({
  target,
  onClose,
}: {
  target: CancelLeaveTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {target && <CancelLeaveForm key={target.id} target={target} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function CancelLeaveForm({ target, onClose }: { target: CancelLeaveTarget; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const cancel = useCancelLeave();
  const valid = reason.trim().length >= LEAVE_REASON_MIN;

  const submit = async () => {
    setTouched(true);
    if (!valid) return;
    try {
      await cancel.mutateAsync({ id: target.id, reason: reason.trim() });
      toast.success(`Permiso ${target.number ?? ''} cancelado`.replace('  ', ' '));
      onClose();
    } catch (err) {
      toast.error(
        apiErrorMessage(err, 'No se pudo cancelar el permiso.', { unavailable: UNAVAILABLE }),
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
        <DialogTitle>Cancelar permiso</DialogTitle>
        <DialogDescription>
          {[target.number, target.typeLabel, target.dates].filter(Boolean).join(' · ')}
        </DialogDescription>
      </DialogHeader>
      <p className="text-sm text-slate-700">
        El permiso no se borra: queda cancelado con tu nombre y el motivo, y esos días vuelven a
        leerse como estaban (retardo, salida anticipada o falta).
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="leave-cancel-reason">Motivo de la cancelación</Label>
        <Textarea
          id="leave-cancel-reason"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Ej.: se capturó en el día equivocado"
          aria-invalid={touched && !valid}
        />
        {touched && !valid && (
          <p role="alert" className="text-sm font-medium text-red-700">
            Escribe el motivo (al menos {LEAVE_REASON_MIN} letras).
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={cancel.isPending} onClick={onClose}>
          Cerrar
        </Button>
        <Button type="submit" variant="destructive" disabled={cancel.isPending}>
          {cancel.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Cancelar permiso
        </Button>
      </DialogFooter>
    </form>
  );
}
