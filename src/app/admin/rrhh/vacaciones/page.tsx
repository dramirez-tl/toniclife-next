'use client';

// Vacaciones: solicitudes, saldos de la plantilla y configuración.
//
// Pedido de Sistemas (9-dic-2026): que RRHH lleve aquí las vacaciones que hoy
// lleva en papel, con un lugar donde se configura todo. Cuatro pestañas:
//  - Solicitudes: lo registrado, con su formato para firma y la autorización de
//    las que quedaron pendientes.
//  - Saldos: una fila por persona; RRHH confirma una vez el saldo del periodo
//    vigente (lo que le corresponde y lo ya disfrutado).
//  - Días por antigüedad: la tabla de la que sale la propuesta de cada saldo.
//  - Días festivos: los que no se descuentan de las vacaciones.
//
// Las vacaciones de UNA persona se registran desde su expediente (pestaña
// «Vacaciones y permisos»): ahí están su saldo y su horario a la vista.
//
// La lista de solicitudes sigue leyendo GET /hr/vacations, que responde la fila
// CRUDA de vacation_requests (snake_case); el mapeo vive en hr.service.ts.

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowDownTrayIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  PrinterIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { DataTablePagination } from '@/components/ui/DataTable';
import { useQueryFilters } from '@/hooks/useQueryFilters';
import { useApproveVacation, useCreateVacation, useVacations } from '@/hooks/useHR';
import { useAppSelector } from '@/store/hooks';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import { csvDateStamp, exportToCsv } from '@/lib/csv-export';
import { EmployeeAvatar } from '@/components/admin/hr/EmployeeAvatar';
import {
  VacationFormDialog,
  VacationReasonDialog,
  type VacationReasonTarget,
} from '@/components/admin/hr/VacationDialogs';
import {
  HolidaysTab,
  VacationBalancesTab,
  VacationRulesTab,
} from '@/components/admin/hr/VacationSettings';
import { apiErrorMessage, csvSafe, formatDateOnly, hasManagePermission } from '../hr-utils';
import {
  VACATION_STATUS_LABELS,
  VACATION_STATUS_VARIANTS,
  type Vacation,
  type VacationStatus,
} from '@/types/hr';

const STATUS_FILTERS: { value: VacationStatus; label: string }[] = [
  { value: 'pending', label: 'Pendientes de firma' },
  { value: 'approved', label: 'Autorizadas' },
  { value: 'rejected', label: 'Rechazadas' },
  { value: 'cancelled', label: 'Canceladas' },
];

const TABS = ['solicitudes', 'saldos', 'antiguedad', 'festivos'] as const;
type TabKey = (typeof TABS)[number];

function isVacationStatus(v: string): v is VacationStatus {
  return STATUS_FILTERS.some((s) => s.value === v) || v === 'draft';
}

export default function VacacionesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VacacionesContent />
    </Suspense>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

function VacacionesContent() {
  const { get, getNumber, setParams } = useQueryFilters({
    tab: 'solicitudes',
    status: 'all',
    page: '1',
    limit: '20',
  });

  const permissions = useAppSelector(selectUserPermissions);
  const roles = useAppSelector(selectUserRoles);
  const canManage = useMemo(() => hasManagePermission(permissions, roles), [permissions, roles]);

  const requestedTab = get('tab');
  // «Saldos» pide hr:manage: sin él se cae a Solicitudes.
  const tab: TabKey =
    TABS.find((t) => t === requestedTab && (t !== 'saldos' || canManage)) ?? 'solicitudes';

  const [createOpen, setCreateOpen] = useState(false);

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      {/* Encabezado */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vacaciones</h1>
          <p className="text-gray-600">Solicitudes, saldos por persona y configuración.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/rrhh">
            <Button variant="secondary">Volver a RRHH</Button>
          </Link>
          <Button variant="outline" onClick={() => setCreateOpen(true)}>
            <PlusIcon className="mr-2 h-4 w-4" />
            Solicitar mis vacaciones
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setParams({ tab: value, status: null })}>
        <TabsList className="flex w-full justify-start overflow-x-auto sm:flex-wrap">
          <TabsTrigger value="solicitudes">Solicitudes</TabsTrigger>
          {canManage && <TabsTrigger value="saldos">Saldos</TabsTrigger>}
          <TabsTrigger value="antiguedad">Días por antigüedad</TabsTrigger>
          <TabsTrigger value="festivos">Días festivos</TabsTrigger>
        </TabsList>

        <TabsContent value="solicitudes">
          <RequestsTab
            canManage={canManage}
            filterStatus={get('status')}
            page={getNumber('page') || 1}
            limit={getNumber('limit') || 20}
            setParams={setParams}
          />
        </TabsContent>

        {canManage && (
          <TabsContent value="saldos">
            <Card>
              <CardContent className="p-4 sm:p-6">
                <VacationBalancesTab />
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="antiguedad">
          <Card>
            <CardContent className="p-4 sm:p-6">
              <VacationRulesTab canManage={canManage} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="festivos">
          <Card>
            <CardContent className="p-4 sm:p-6">
              <HolidaysTab canManage={canManage} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {createOpen && <NuevaSolicitudDialog onOpenChange={setCreateOpen} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Solicitudes
// ---------------------------------------------------------------------------

function RequestsTab({
  canManage,
  filterStatus,
  page,
  limit,
  setParams,
}: {
  canManage: boolean;
  filterStatus: string;
  page: number;
  limit: number;
  setParams: (updates: Record<string, string | null>) => void;
}) {
  const [search, setSearch] = useState('');
  const [printId, setPrintId] = useState<string | null>(null);
  const [reasonTarget, setReasonTarget] = useState<VacationReasonTarget | null>(null);

  const { data, isLoading, isFetching, error } = useVacations({
    status: isVacationStatus(filterStatus) ? filterStatus : undefined,
    page,
    limit,
  });

  // Memorizado: el arreglo alimenta un useMemo y un `?? []` suelto crea uno
  // nuevo en cada render.
  const vacations = useMemo(() => data?.data ?? [], [data]);
  const total = data?.pagination.total ?? vacations.length;

  const approveVacation = useApproveVacation();
  const isProcessing = approveVacation.isPending;

  // El API no busca por nombre en vacaciones: el filtro es sobre lo cargado.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vacations;
    return vacations.filter(
      (v) =>
        (v.employeeName ?? '').toLowerCase().includes(q) ||
        (v.employeeNumber ?? '').toLowerCase().includes(q),
    );
  }, [vacations, search]);

  const handleApprove = async (v: Vacation) => {
    try {
      await approveVacation.mutateAsync({ id: v.id });
      toast.success('Solicitud autorizada', {
        description: 'Los días ya se descontaron del saldo del periodo.',
      });
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudo autorizar la solicitud'));
    }
  };

  const handleExport = () => {
    exportToCsv(
      `vacaciones-${csvDateStamp()}`,
      [
        'Folio',
        'Numero',
        'Empleado',
        'Inicio',
        'Fin',
        'Dias',
        'Estado',
        'Observaciones',
        'Motivo de rechazo',
        'Registrada',
      ],
      filtered.map((v) => [
        csvSafe(v.requestNumber),
        csvSafe(v.employeeNumber),
        csvSafe(v.employeeName),
        v.startDate,
        v.endDate,
        v.totalBusinessDays ?? '',
        VACATION_STATUS_LABELS[v.status] ?? v.status,
        csvSafe(v.requestComments),
        csvSafe(v.rejectionReason),
        v.createdAt ? v.createdAt.slice(0, 10) : '',
      ]),
    );
    toast.success('Solicitudes exportadas');
  };

  return (
    <>
      {/* Filtros */}
      <Card className="mb-6">
        <CardContent className="flex flex-col gap-3 p-4 sm:p-6 lg:flex-row lg:items-end">
          <div className="flex-1">
            <Label className="mb-1 block text-xs text-muted-foreground">Buscar</Label>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nombre o número de empleado (en la página actual)"
            />
          </div>
          <div className="w-full lg:w-56">
            <Label className="mb-1 block text-xs text-muted-foreground">Estado</Label>
            <SearchableSelect
              options={STATUS_FILTERS}
              value={filterStatus}
              onChange={(v) => setParams({ status: v, page: null })}
              allLabel="Todos los estados"
              allValue="all"
            />
          </div>
          <Button variant="outline" onClick={handleExport} disabled={filtered.length === 0}>
            <ArrowDownTrayIcon className="mr-2 h-4 w-4" />
            Exportar CSV
          </Button>
        </CardContent>
      </Card>

      {error ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="flex items-center gap-3 p-6 text-red-700">
            <ExclamationTriangleIcon className="h-6 w-6 shrink-0" />
            <p className="text-sm">No se pudieron cargar las solicitudes de vacaciones.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {isLoading && !data ? 'Cargando…' : `${total.toLocaleString('es-MX')} solicitudes`}
          </p>

          <div className="space-y-3">
            {isLoading && !data ? (
              <>
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-28 w-full" />
              </>
            ) : filtered.length === 0 ? (
              <Card>
                <CardContent className="p-10 text-center">
                  <CalendarDaysIcon className="mx-auto mb-3 h-12 w-12 text-muted-foreground/50" />
                  <p className="text-sm font-medium">No se encontraron solicitudes</p>
                  <p className="text-sm text-muted-foreground">
                    Las vacaciones se registran desde el expediente de cada persona, en «Vacaciones
                    y permisos».
                  </p>
                </CardContent>
              </Card>
            ) : (
              filtered.map((v) => {
                const name = v.employeeName ?? 'Empleado';
                const isPending = v.status === 'pending';
                const days = v.totalBusinessDays ?? v.totalCalendarDays ?? 0;
                return (
                  <Card
                    key={v.id}
                    className={isPending ? 'border-l-4 border-l-amber-500' : undefined}
                  >
                    <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5">
                      <div className="flex min-w-0 items-start gap-3">
                        <EmployeeAvatar name={name} size={44} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/admin/rrhh/empleados/${v.employeeId}?tab=vacaciones`}
                              className="font-semibold text-gray-900 underline-offset-2 hover:underline"
                            >
                              {name}
                            </Link>
                            {v.employeeNumber ? (
                              <span className="font-mono text-xs text-muted-foreground">
                                {v.employeeNumber}
                              </span>
                            ) : null}
                            {v.requestNumber ? (
                              <span className="text-xs text-muted-foreground">
                                · {v.requestNumber}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-sm">
                            <CalendarDaysIcon className="mr-1 inline h-4 w-4 text-muted-foreground" />
                            {formatDateOnly(v.startDate)} — {formatDateOnly(v.endDate)}
                            <span className="ml-2 font-semibold text-[#3E667D]">
                              {days} {Number(days) === 1 ? 'día' : 'días'}
                            </span>
                          </p>
                          {v.requestComments ? (
                            <p className="mt-1 text-sm text-muted-foreground">
                              <span className="font-medium">Observaciones:</span>{' '}
                              {v.requestComments}
                            </p>
                          ) : null}
                          {v.status === 'rejected' && v.rejectionReason ? (
                            <p className="mt-1 text-sm text-red-600">
                              <span className="font-medium">Motivo del rechazo:</span>{' '}
                              {v.rejectionReason}
                            </p>
                          ) : null}
                          {v.status === 'cancelled' && v.cancellationReason ? (
                            <p className="mt-1 text-sm text-muted-foreground">
                              <span className="font-medium">Motivo de la cancelación:</span>{' '}
                              {v.cancellationReason}
                            </p>
                          ) : null}
                          <p className="mt-2 text-xs text-muted-foreground">
                            Registrada el {formatDateOnly(v.createdAt)}
                            {v.approvedAt ? ` · Autorizada el ${formatDateOnly(v.approvedAt)}` : ''}
                            {v.rejectedAt ? ` · Rechazada el ${formatDateOnly(v.rejectedAt)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-3">
                        <Badge variant={VACATION_STATUS_VARIANTS[v.status] ?? 'secondary'}>
                          {isPending
                            ? 'Pendiente de firma'
                            : v.status === 'approved'
                              ? 'Autorizada'
                              : (VACATION_STATUS_LABELS[v.status] ?? v.status)}
                        </Badge>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button variant="outline" size="sm" onClick={() => setPrintId(v.id)}>
                            <PrinterIcon className="mr-1 h-4 w-4" />
                            Formato
                          </Button>
                          {isPending && canManage && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-red-600 hover:bg-red-50"
                                onClick={() =>
                                  setReasonTarget({
                                    id: v.id,
                                    mode: 'reject',
                                    number: v.requestNumber,
                                    description: `${name} · ${formatDateOnly(v.startDate)} — ${formatDateOnly(v.endDate)}`,
                                    approved: false,
                                  })
                                }
                                disabled={isProcessing}
                              >
                                <XCircleIcon className="mr-1 h-4 w-4" />
                                Rechazar
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => void handleApprove(v)}
                                disabled={isProcessing}
                              >
                                <CheckCircleIcon className="mr-1 h-4 w-4" />
                                Autorizar
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>

          {vacations.length > 0 && (
            <div className="mt-4">
              <DataTablePagination
                currentPage={page}
                pageSize={limit}
                totalItems={total}
                isLoading={isLoading || isFetching}
                onPageChange={(p) => setParams({ page: String(p) })}
                onPageSizeChange={(size) => setParams({ limit: String(size), page: null })}
                pageSizeOptions={[20, 50, 100]}
              />
            </div>
          )}
        </>
      )}

      <VacationFormDialog requestId={printId} onClose={() => setPrintId(null)} />
      <VacationReasonDialog target={reasonTarget} onClose={() => setReasonTarget(null)} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Nueva solicitud (para el usuario de la sesión)
// ---------------------------------------------------------------------------

function NuevaSolicitudDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [comments, setComments] = useState('');
  const createVacation = useCreateVacation();

  const validRange = !!startDate && !!endDate && endDate >= startDate;

  const submit = async () => {
    if (!startDate || !endDate) {
      toast.error('Las fechas de inicio y fin son obligatorias');
      return;
    }
    if (!validRange) {
      toast.error('La fecha de fin no puede ser anterior a la de inicio');
      return;
    }
    try {
      await createVacation.mutateAsync({
        startDate,
        endDate,
        comments: comments.trim() || undefined,
      });
      toast.success('Solicitud enviada', {
        description: 'Queda pendiente hasta que RRHH la autorice.',
      });
      onOpenChange(false);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudo crear la solicitud'));
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Solicitar mis vacaciones</DialogTitle>
          <DialogDescription>
            La solicitud se registra a nombre del usuario con el que iniciaste sesión y queda
            pendiente hasta que RRHH la autorice.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Inicio</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Fin</Label>
              <Input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
          {validRange && (
            <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              El sistema cuenta los días laborables de tu horario, sin festivos, y los carga a tu
              periodo con saldo confirmado.
            </p>
          )}
          <div className="grid gap-1.5">
            <Label>Observaciones</Label>
            <Textarea
              rows={3}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Opcional"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={createVacation.isPending}
          >
            Cancelar
          </Button>
          <Button onClick={() => void submit()} disabled={createVacation.isPending}>
            {createVacation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Enviar solicitud
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
