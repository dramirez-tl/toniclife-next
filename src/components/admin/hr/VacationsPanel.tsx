'use client';

// Pestaña «Vacaciones y permisos» del expediente.
//
// Pedido de Sistemas (9-dic-2026): que RRHH gestione desde el expediente los
// permisos y las vacaciones que hoy lleva en papel. Aquí se ve, de arriba a
// abajo: los saldos por periodo (lo que dice el formato en «Correspondiente al
// periodo» y «Días pendientes»), las solicitudes de vacaciones con su formato
// para firma, y los permisos de la persona.

import { useState } from 'react';
import { toast } from 'sonner';
import { ExclamationTriangleIcon, PlusIcon, PrinterIcon } from '@heroicons/react/24/outline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { apiErrorMessage } from '@/lib/api-error';
import { useApproveVacation, useLeaves, useVacationSummary } from '@/hooks/useHR';
import { dateRangeLabel, shortDate } from '@/lib/attendance/calendar';
import { LEAVE_SCOPE_LABELS } from '@/lib/attendance/leaves';
import {
  PERIOD_STATUS_LABELS,
  daysLabel,
  longDate,
  seniorityLabel,
  workDaysLabel,
} from '@/lib/vacations';
import {
  VACATION_STATUS_LABELS,
  VACATION_STATUS_VARIANTS,
  type EmployeeLeave,
  type VacationPeriod,
  type VacationRequest,
} from '@/types/hr';
import { CancelLeaveDialog, LeaveDialog, type CancelLeaveTarget } from './LeaveDialog';
import {
  RegisterVacationDialog,
  VACATIONS_UNAVAILABLE,
  VacationBalanceDialog,
  VacationFormDialog,
  VacationReasonDialog,
  type VacationReasonTarget,
} from './VacationDialogs';

interface VacationsPanelProps {
  employeeId: string;
  employeeName?: string | null;
  /** Con hr:manage se confirman saldos y se registran, autorizan y cancelan. */
  canManage?: boolean;
}

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">{children}</h3>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function VacationsPanel({ employeeId, employeeName, canManage = false }: VacationsPanelProps) {
  const { data: summary, isLoading, isError, error, refetch, isFetching } =
    useVacationSummary(employeeId);
  const leavesQuery = useLeaves({ employeeId, limit: 50 });
  const approve = useApproveVacation();

  const [registerOpen, setRegisterOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [balancePeriod, setBalancePeriod] = useState<VacationPeriod | null>(null);
  const [printId, setPrintId] = useState<string | null>(null);
  const [reasonTarget, setReasonTarget] = useState<VacationReasonTarget | null>(null);
  const [cancelLeave, setCancelLeave] = useState<CancelLeaveTarget | null>(null);

  if (isLoading && !summary) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (isError || !summary) {
    return (
      <div className="py-8 text-center">
        <p className="text-sm font-medium">
          {apiErrorMessage(error, 'No se pudieron cargar las vacaciones.', {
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
      </div>
    );
  }

  const { employee, periods, requests } = summary;
  const leaves = leavesQuery.data?.data ?? [];
  const canRegister = canManage && summary.ready && !!employee.hireDate;

  const handleApprove = async (request: VacationRequest) => {
    try {
      await approve.mutateAsync({ id: request.id });
      toast.success(`Solicitud ${request.number ?? ''} autorizada`.replace('  ', ' '), {
        description: `Se descontaron ${daysLabel(request.days)} del periodo ${request.periodLabel ?? ''}.`,
      });
    } catch (err) {
      toast.error(
        apiErrorMessage(err, 'No se pudo autorizar la solicitud.', {
          unavailable: VACATIONS_UNAVAILABLE,
        }),
      );
    }
  };

  const periodColumns: DataTableColumn<VacationPeriod>[] = [
    {
      key: 'period',
      header: 'Periodo',
      render: (p) => (
        <div>
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {p.label}
            <Badge variant={p.status === 'current' ? 'info' : 'outline'}>
              {PERIOD_STATUS_LABELS[p.status]}
            </Badge>
          </p>
          <p className="text-xs text-muted-foreground">
            {dateRangeLabel(p.startDate, p.endDate)} ·{' '}
            {p.yearsOfService === 1 ? '1 año' : `${p.yearsOfService} años`} de servicio
          </p>
        </div>
      ),
    },
    {
      key: 'entitled',
      header: 'Le corresponden',
      cellClassName: 'tabular-nums',
      render: (p) => (
        <div>
          <p className="text-sm">{daysLabel(p.entitledDays + p.additionalDays)}</p>
          {p.additionalDays > 0 && (
            <p className="text-xs text-muted-foreground">
              {p.entitledDays} + {p.additionalDays} adicionales
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'used',
      header: 'Disfrutados',
      cellClassName: 'tabular-nums',
      render: (p) =>
        p.stored ? (
          <div>
            <p className="text-sm">{daysLabel(p.usedDays)}</p>
            {p.pendingRequestDays > 0 && (
              <p className="text-xs text-amber-700">
                + {daysLabel(p.pendingRequestDays)} por firmar
              </p>
            )}
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      key: 'available',
      header: 'Pendientes por disfrutar',
      cellClassName: 'tabular-nums',
      render: (p) =>
        p.stored ? (
          <span className="text-sm font-semibold">{daysLabel(p.availableDays)}</span>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      key: 'state',
      header: 'Saldo',
      render: (p) =>
        p.stored ? (
          <Badge variant="success">Confirmado</Badge>
        ) : (
          <div>
            <Badge variant="warning">Por confirmar</Badge>
            <p className="mt-0.5 text-xs text-muted-foreground">Es la propuesta de la tabla.</p>
          </div>
        ),
    },
    ...(canManage && summary.ready
      ? [
          {
            key: 'actions',
            header: '',
            cellClassName: 'text-right',
            render: (p: VacationPeriod) => (
              <Button
                type="button"
                size="sm"
                variant={p.stored ? 'ghost' : 'outline'}
                onClick={() => setBalancePeriod(p)}
              >
                {p.stored ? 'Corregir' : 'Confirmar saldo'}
              </Button>
            ),
          },
        ]
      : []),
  ];

  const requestColumns: DataTableColumn<VacationRequest>[] = [
    {
      key: 'dates',
      header: 'Vacaciones',
      render: (v) => (
        <div>
          <p className="text-sm font-medium">{dateRangeLabel(v.startDate, v.endDate)}</p>
          <p className="text-xs text-muted-foreground">
            {v.number ?? 'Sin folio'}
            {v.returnDate ? ` · regresa el ${longDate(v.returnDate)}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'days',
      header: 'Días',
      cellClassName: 'tabular-nums text-sm whitespace-nowrap',
      render: (v) => daysLabel(v.days),
    },
    {
      key: 'period',
      header: 'Periodo',
      cellClassName: 'text-sm whitespace-nowrap',
      render: (v) => v.periodLabel ?? '—',
    },
    {
      key: 'status',
      header: 'Estado',
      render: (v) => (
        <div>
          <Badge variant={VACATION_STATUS_VARIANTS[v.status] ?? 'secondary'}>
            {v.status === 'pending'
              ? 'Pendiente de firma'
              : v.status === 'approved'
                ? 'Autorizada'
                : (VACATION_STATUS_LABELS[v.status] ?? v.status)}
          </Badge>
          {(v.rejectionReason || v.cancellationReason) && (
            <p className="mt-0.5 max-w-[16rem] text-xs text-muted-foreground">
              {v.rejectionReason ?? v.cancellationReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      cellClassName: 'text-right',
      render: (v) => {
        const open = v.status === 'pending' || v.status === 'approved';
        const description = `${dateRangeLabel(v.startDate, v.endDate)} · ${daysLabel(v.days)}`;
        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button type="button" size="sm" variant="outline" onClick={() => setPrintId(v.id)}>
              <PrinterIcon className="mr-1 h-4 w-4" />
              Formato
            </Button>
            {canManage && v.status === 'pending' && (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={approve.isPending}
                  onClick={() => void handleApprove(v)}
                >
                  Autorizar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-red-700 hover:bg-red-50"
                  onClick={() =>
                    setReasonTarget({
                      id: v.id,
                      mode: 'reject',
                      number: v.number,
                      description,
                      approved: false,
                    })
                  }
                >
                  Rechazar
                </Button>
              </>
            )}
            {canManage && open && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-red-700 hover:bg-red-50"
                onClick={() =>
                  setReasonTarget({
                    id: v.id,
                    mode: 'cancel',
                    number: v.number,
                    description,
                    approved: v.status === 'approved',
                  })
                }
              >
                Cancelar
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const leaveColumns: DataTableColumn<EmployeeLeave>[] = [
    {
      key: 'type',
      header: 'Permiso',
      render: (l) => (
        <div>
          <p className="text-sm font-medium">{l.typeLabel}</p>
          <p className="text-xs text-muted-foreground">
            {l.number} · {LEAVE_SCOPE_LABELS[l.scope]}
          </p>
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Fechas',
      cellClassName: 'text-sm',
      render: (l) => (
        <div>
          <p>{dateRangeLabel(l.startDate, l.endDate)}</p>
          {l.scope === 'day' && (
            <p className="text-xs text-muted-foreground">
              {l.withPay ? 'Con goce de sueldo' : 'Sin goce de sueldo'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Motivo',
      cellClassName: 'text-xs text-muted-foreground max-w-[18rem]',
      render: (l) => (
        <div>
          <p>{l.reason}</p>
          {l.authorizedByName && <p>Autorizó: {l.authorizedByName}</p>}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      render: (l) =>
        l.status === 'approved' ? (
          <Badge variant="success">Vigente</Badge>
        ) : (
          <div>
            <Badge variant="secondary">Cancelado</Badge>
            {l.cancellationReason && (
              <p className="mt-0.5 max-w-[14rem] text-xs text-muted-foreground">
                {l.cancellationReason}
              </p>
            )}
          </div>
        ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: '',
            cellClassName: 'text-right',
            render: (l: EmployeeLeave) =>
              l.status === 'approved' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-red-700 hover:bg-red-50"
                  onClick={() =>
                    setCancelLeave({
                      id: l.id,
                      number: l.number,
                      typeLabel: l.typeLabel,
                      dates: dateRangeLabel(l.startDate, l.endDate),
                    })
                  }
                >
                  Cancelar
                </Button>
              ) : null,
          },
        ]
      : []),
  ];

  const pendingBalance = periods.filter((p) => !p.stored && p.status === 'current').length > 0;

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Vacaciones y permisos</h2>
          <p className="text-sm text-muted-foreground">
            {employee.hireDate
              ? `Ingreso el ${shortDate(employee.hireDate)} · ${seniorityLabel(employee.yearsOfService)} · trabaja ${workDaysLabel(employee.workDays)}`
              : 'Sin fecha de ingreso en el expediente'}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setLeaveOpen(true)}>
              <PlusIcon className="mr-1.5 h-4 w-4" />
              Dar permiso
            </Button>
            <Button type="button" disabled={!canRegister} onClick={() => setRegisterOpen(true)}>
              <PlusIcon className="mr-1.5 h-4 w-4" />
              Registrar vacaciones
            </Button>
          </div>
        )}
      </div>

      {!summary.ready && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
        >
          <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
          {VACATIONS_UNAVAILABLE}
        </p>
      )}
      {!employee.hireDate && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
        >
          <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
          Captura la fecha de ingreso en «Datos»: de ella salen sus periodos y los días que le
          corresponden.
        </p>
      )}

      {/* Saldos por periodo */}
      {summary.ready && employee.hireDate && (
        <section className="space-y-2">
          <SectionTitle
            hint={
              pendingBalance
                ? 'Confirma el saldo del periodo vigente: el total de días y cuántos le quedan por disfrutar según el control de RRHH. Después baja solo con cada solicitud.'
                : 'Cada periodo nace en su aniversario. Se pueden adelantar días del periodo siguiente.'
            }
          >
            Saldo por periodo
          </SectionTitle>
          <DataTable
            columns={periodColumns}
            data={periods}
            getRowKey={(p) => String(p.periodYear)}
            minWidthClassName="min-w-[720px]"
            emptyMessage="Sin periodos"
          />
        </section>
      )}

      {/* Solicitudes */}
      {summary.ready && (
        <section className="space-y-2">
          <SectionTitle hint="«Formato» arma la Solicitud y constancia de vacaciones para firma.">
            Vacaciones registradas
          </SectionTitle>
          <DataTable
            columns={requestColumns}
            data={requests}
            getRowKey={(v) => v.id}
            minWidthClassName="min-w-[760px]"
            emptyState={
              <div className="py-6 text-center">
                <p className="text-sm font-medium">Sin vacaciones registradas</p>
                {canRegister && (
                  <p className="text-xs text-muted-foreground">
                    Usa «Registrar vacaciones» cuando entregue su solicitud.
                  </p>
                )}
              </div>
            }
          />
        </section>
      )}

      {/* Permisos */}
      <section className="space-y-2">
        <SectionTitle hint="Ajustes de horario y días completos que no son vacaciones. También se dan desde el calendario de Asistencia.">
          Permisos
        </SectionTitle>
        {leavesQuery.data && !leavesQuery.data.ready ? (
          <p className="text-sm text-muted-foreground">
            Los permisos todavía no están habilitados en el servidor (falta aplicar la migración
            232).
          </p>
        ) : (
          <DataTable
            columns={leaveColumns}
            data={leaves}
            isLoading={leavesQuery.isLoading && !leavesQuery.data}
            getRowKey={(l) => l.id}
            minWidthClassName="min-w-[720px]"
            emptyState={
              <div className="py-6 text-center">
                <p className="text-sm font-medium">Sin permisos registrados</p>
              </div>
            }
          />
        )}
      </section>

      {canManage && (
        <>
          <RegisterVacationDialog
            open={registerOpen}
            onOpenChange={setRegisterOpen}
            employeeName={employeeName}
            summary={summary}
            onRegistered={(request) => setPrintId(request.id)}
          />
          <VacationBalanceDialog
            target={balancePeriod ? { employeeId, employeeName, period: balancePeriod } : null}
            onClose={() => setBalancePeriod(null)}
          />
          <VacationReasonDialog target={reasonTarget} onClose={() => setReasonTarget(null)} />
          <LeaveDialog
            open={leaveOpen}
            onOpenChange={setLeaveOpen}
            employeeId={employeeId}
            employeeName={employeeName}
            day={null}
            date={summary.today}
            calendarDays={[]}
          />
          <CancelLeaveDialog target={cancelLeave} onClose={() => setCancelLeave(null)} />
        </>
      )}
      <VacationFormDialog requestId={printId} onClose={() => setPrintId(null)} />
    </div>
  );
}
