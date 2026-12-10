'use client';

// Configuración de vacaciones (RRHH › Vacaciones): los saldos de toda la
// plantilla, la tabla de días por antigüedad y los días festivos.
//
// Pedido de Sistemas (9-dic-2026): "que hagas donde configuran todo eso de las
// vacaciones para decirle a RRHH cómo tiene que ir pasando esa información".
// La información que RRHH tiene que pasar es UNA por persona: el saldo del
// periodo vigente (lo que le corresponde y lo que ya disfrutó). Lo demás lo
// calcula el sistema con la fecha de ingreso, el horario y los festivos.

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable, DataTablePagination, type DataTableColumn } from '@/components/ui/DataTable';
import { apiErrorMessage } from '@/lib/api-error';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  useCreateHoliday,
  useHolidays,
  useSaveVacationRules,
  useUpdateHoliday,
  useVacationBalances,
  useVacationRules,
} from '@/hooks/useHR';
import { shortDate } from '@/lib/attendance/calendar';
import {
  MAX_RULE_YEARS,
  daysLabel,
  longDate,
  missingOfficialHolidays,
  ruleRangeLabel,
  rulesFromRows,
  rulesToRows,
  sameRules,
  seniorityLabel,
  type RuleRowState,
} from '@/lib/vacations';
import {
  HOLIDAY_TYPE_LABELS,
  type Holiday,
  type HolidayType,
  type VacationBalanceFilter,
  type VacationBalanceRow,
  type VacationPeriod,
  type VacationRule,
} from '@/types/hr';
import {
  VACATIONS_UNAVAILABLE,
  VacationBalanceDialog,
  type VacationBalanceTarget,
} from './VacationDialogs';

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
    >
      <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function LoadError({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="py-8 text-center">
      <p className="text-sm font-medium">{message}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-3"
        disabled={retrying}
        onClick={onRetry}
      >
        Reintentar
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Saldos de la plantilla
// ---------------------------------------------------------------------------

const BALANCE_FILTERS: { value: VacationBalanceFilter; label: string }[] = [
  { value: 'pending', label: 'Por confirmar' },
  { value: 'confirmed', label: 'Confirmados' },
  { value: 'all', label: 'Todos' },
  { value: 'no_hire_date', label: 'Sin fecha de ingreso' },
];

export function VacationBalancesTab() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VacationBalanceFilter>('pending');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [target, setTarget] = useState<VacationBalanceTarget | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  const { data, isLoading, isFetching, isError, error, refetch } = useVacationBalances({
    search: debouncedSearch || undefined,
    filter,
    page,
    limit,
  });

  const openBalance = (row: VacationBalanceRow, period: VacationPeriod) =>
    setTarget({ employeeId: row.id, employeeName: row.name, period });

  const columns: DataTableColumn<VacationBalanceRow>[] = [
    {
      key: 'employee',
      header: 'Persona',
      render: (row) => (
        <div className="min-w-0">
          <Link
            href={`/admin/rrhh/empleados/${row.id}?tab=vacaciones`}
            className="text-sm font-medium text-[#0A4B94] underline-offset-2 hover:underline"
          >
            {row.name ?? 'Sin nombre'}
          </Link>
          <p className="text-xs text-muted-foreground">
            {[row.noiNumber ? `Nómina ${row.noiNumber}` : row.employeeNumber, row.departmentName]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      ),
    },
    {
      key: 'hire',
      header: 'Ingreso',
      render: (row) =>
        row.hireDate ? (
          <div className="whitespace-nowrap">
            <p className="text-sm">{shortDate(row.hireDate)}</p>
            <p className="text-xs text-muted-foreground">{seniorityLabel(row.yearsOfService)}</p>
          </div>
        ) : (
          <span className="text-sm text-amber-700">Sin fecha de ingreso</span>
        ),
    },
    {
      key: 'period',
      header: 'Periodo vigente',
      render: (row) =>
        row.current ? (
          <div className="whitespace-nowrap">
            <p className="text-sm font-medium">{row.current.label}</p>
            <p className="text-xs text-muted-foreground">
              hasta el {shortDate(row.current.endDate)}
            </p>
          </div>
        ) : row.next ? (
          <div>
            <p className="text-sm text-muted-foreground">Primer año</p>
            <p className="text-xs text-muted-foreground">
              Su periodo {row.next.label} nace el {shortDate(row.next.startDate)}
            </p>
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
    },
    {
      key: 'entitled',
      header: 'Le corresponden',
      cellClassName: 'tabular-nums text-sm',
      render: (row) =>
        row.current ? daysLabel(row.current.entitledDays + row.current.additionalDays) : '—',
    },
    {
      key: 'used',
      header: 'Disfrutados',
      cellClassName: 'tabular-nums text-sm',
      render: (row) => (row.current?.stored ? daysLabel(row.current.usedDays) : '—'),
    },
    {
      key: 'available',
      header: 'Pendientes',
      cellClassName: 'tabular-nums text-sm font-semibold',
      render: (row) => (row.current?.stored ? daysLabel(row.current.availableDays) : '—'),
    },
    {
      key: 'state',
      header: 'Saldo',
      render: (row) =>
        row.current ? (
          row.current.stored ? (
            <Badge variant="success">Confirmado</Badge>
          ) : (
            <Badge variant="warning">Por confirmar</Badge>
          )
        ) : row.hireDate ? (
          <Badge variant="secondary">Primer año</Badge>
        ) : (
          <Badge variant="secondary">Sin periodos</Badge>
        ),
    },
    {
      key: 'actions',
      header: '',
      cellClassName: 'text-right',
      render: (row) => {
        const period = row.current ?? null;
        if (!period || !data?.ready) return null;
        return (
          <Button
            type="button"
            size="sm"
            variant={period.stored ? 'ghost' : 'outline'}
            onClick={() => openBalance(row, period)}
          >
            {period.stored ? 'Corregir' : 'Confirmar saldo'}
          </Button>
        );
      },
    },
  ];

  if (isError && !data) {
    return (
      <LoadError
        message={apiErrorMessage(error, 'No se pudieron cargar los saldos.', {
          unavailable: VACATIONS_UNAVAILABLE,
        })}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    );
  }

  const totals = data?.totals;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Saldos de la plantilla</h2>
        <p className="text-sm text-muted-foreground">
          Por cada persona se confirma una sola vez el saldo de su periodo vigente: los días que le
          corresponden y los que ya disfrutó según sus formatos firmados. Después el saldo baja solo
          con cada solicitud autorizada.
        </p>
      </div>

      {data && !data.ready && <Notice>{VACATIONS_UNAVAILABLE}</Notice>}

      {totals && (
        <p className="text-sm text-slate-700">
          <span className="font-semibold">{totals.pendingBalance.toLocaleString('es-MX')}</span> por
          confirmar · {totals.confirmed.toLocaleString('es-MX')} confirmados ·{' '}
          {totals.firstYear.toLocaleString('es-MX')} en su primer año
          {totals.withoutHireDate > 0
            ? ` · ${totals.withoutHireDate.toLocaleString('es-MX')} sin fecha de ingreso`
            : ''}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Label htmlFor="balances-search" className="mb-1 block text-xs text-muted-foreground">
            Buscar
          </Label>
          <Input
            id="balances-search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Nombre, número o departamento"
          />
        </div>
        <div className="w-full sm:w-60">
          <Label htmlFor="balances-filter" className="mb-1 block text-xs text-muted-foreground">
            Ver
          </Label>
          <Select
            value={filter}
            onValueChange={(value) => {
              setFilter(value as VacationBalanceFilter);
              setPage(1);
            }}
          >
            <SelectTrigger id="balances-filter" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BALANCE_FILTERS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading && !data}
        getRowKey={(row) => row.id}
        minWidthClassName="min-w-[920px]"
        emptyState={
          <div className="py-8 text-center">
            <p className="text-sm font-medium">
              {filter === 'pending' && !debouncedSearch
                ? 'No queda nadie por confirmar'
                : 'Nadie coincide con la búsqueda'}
            </p>
          </div>
        }
      />

      {data && data.pagination.total > 0 && (
        <DataTablePagination
          currentPage={data.pagination.page}
          pageSize={data.pagination.limit}
          totalItems={data.pagination.total}
          isLoading={isFetching}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setLimit(size);
            setPage(1);
          }}
          pageSizeOptions={[50, 100, 200]}
        />
      )}

      <VacationBalanceDialog target={target} onClose={() => setTarget(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Días por antigüedad
// ---------------------------------------------------------------------------

export function VacationRulesTab({ canManage }: { canManage: boolean }) {
  const { data, isError, error, isFetching, refetch } = useVacationRules();

  if (!data) {
    return isError ? (
      <LoadError
        message={apiErrorMessage(error, 'No se pudo cargar la tabla de antigüedad.')}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  }

  // Al guardar llega la tabla nueva y el editor arranca de ella.
  return <RulesEditor key={JSON.stringify(data)} saved={data} canManage={canManage} />;
}

function RulesEditor({ saved, canManage }: { saved: VacationRule[]; canManage: boolean }) {
  const [rows, setRows] = useState<RuleRowState[]>(() => rulesToRows(saved));
  const save = useSaveVacationRules();
  const result = rulesFromRows(rows);
  const changed = !result.error && !sameRules(result.rules, saved);

  const setRow = (index: number, patch: Partial<RuleRowState>) =>
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const addRow = () =>
    setRows((prev) => {
      const last = prev[prev.length - 1];
      const lastTo = last && /^\d+$/.test(last.yearsTo) ? Number(last.yearsTo) : 0;
      const lastDays = last && /^\d+$/.test(last.days) ? Number(last.days) : 10;
      return [
        ...prev,
        {
          yearsTo: String(Math.min(lastTo + 5, MAX_RULE_YEARS)),
          days: String(lastDays + 2),
        },
      ];
    });

  const submit = async () => {
    if (result.error) return;
    try {
      await save.mutateAsync(result.rules);
      toast.success('Tabla de antigüedad guardada');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudo guardar la tabla.'));
    }
  };

  // El «desde» de cada renglón sale del «hasta» del anterior.
  const fromOf = (index: number): number => {
    let from = 1;
    for (let i = 0; i < index; i += 1) {
      const to = /^\d+$/.test(rows[i].yearsTo) ? Number(rows[i].yearsTo) : from;
      from = to + 1;
    }
    return from;
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Días por antigüedad</h2>
        <p className="text-sm text-muted-foreground">
          Cuántos días de vacaciones tocan al cumplir cada año de servicio. Es la propuesta con la
          que abre cada saldo; cambiarla no mueve los saldos que ya están confirmados.
        </p>
      </div>

      <div className="max-w-xl overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Años de servicio</th>
              <th className="px-3 py-2 font-medium">Hasta (años)</th>
              <th className="px-3 py-2 font-medium">Días de vacaciones</th>
              {canManage && <th className="w-10 px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const from = fromOf(index);
              const to = /^\d+$/.test(row.yearsTo) ? Number(row.yearsTo) : from;
              return (
                // El orden de los renglones ES su identidad: no hay otra llave estable.
                <tr key={index} className="border-t">
                  <td className="px-3 py-2 font-medium">
                    {ruleRangeLabel({ yearsFrom: from, yearsTo: Math.max(to, from) })}
                  </td>
                  <td className="px-3 py-2">
                    {canManage ? (
                      <Input
                        aria-label={`Renglón ${index + 1}: hasta cuántos años`}
                        inputMode="numeric"
                        className="h-8 w-20"
                        value={row.yearsTo}
                        onChange={(event) => setRow(index, { yearsTo: event.target.value })}
                      />
                    ) : (
                      row.yearsTo
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {canManage ? (
                      <Input
                        aria-label={`Renglón ${index + 1}: días de vacaciones`}
                        inputMode="numeric"
                        className="h-8 w-20"
                        value={row.days}
                        onChange={(event) => setRow(index, { days: event.target.value })}
                      />
                    ) : (
                      daysLabel(Number(row.days))
                    )}
                  </td>
                  {canManage && (
                    <td className="px-3 py-2 text-right">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-red-700 hover:bg-red-50"
                        aria-label={`Quitar el renglón ${index + 1}`}
                        disabled={rows.length === 1}
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canManage && (
        <>
          {result.error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {result.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={addRow}>
              <PlusIcon className="mr-1.5 h-4 w-4" />
              Agregar renglón
            </Button>
            <Button
              type="button"
              disabled={!changed || save.isPending}
              onClick={() => void submit()}
            >
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar tabla
            </Button>
            {changed && (
              <Button
                type="button"
                variant="ghost"
                disabled={save.isPending}
                onClick={() => setRows(rulesToRows(saved))}
              >
                Deshacer cambios
              </Button>
            )}
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        La tabla cargada de origen es la de la Ley Federal del Trabajo (artículo 76, vigente desde
        2023): 12 días el primer año, 2 más por año hasta 20, y 2 más por cada cinco años.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Días festivos
// ---------------------------------------------------------------------------

const HOLIDAY_TYPES: HolidayType[] = ['official', 'company', 'bridge'];

interface HolidayFormTarget {
  /** null = festivo nuevo. */
  holiday: Holiday | null;
  year: number;
  today: string;
}

/** El día en que cae en `year` (los que se repiten guardan el año en que se dieron de alta). */
const holidayDateIn = (holiday: Holiday, year: number): string =>
  holiday.recurring ? `${year}${holiday.date.slice(4)}` : holiday.date;

export function HolidaysTab({ canManage }: { canManage: boolean }) {
  const [year, setYear] = useState<number | undefined>(undefined);
  const { data, isError, error, isFetching, refetch } = useHolidays(year);
  const createHoliday = useCreateHoliday();
  const updateHoliday = useUpdateHoliday();
  const [formTarget, setFormTarget] = useState<HolidayFormTarget | null>(null);
  const [loadingOfficial, setLoadingOfficial] = useState(false);

  if (!data) {
    return isError ? (
      <LoadError
        message={apiErrorMessage(error, 'No se pudieron cargar los días festivos.')}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    ) : (
      <Skeleton className="h-64 w-full" />
    );
  }

  const shownYear = data.year;
  const holidays = data.data
    .slice()
    .sort((a, b) => holidayDateIn(a, shownYear).localeCompare(holidayDateIn(b, shownYear)));
  const missing = canManage ? missingOfficialHolidays(shownYear, data.data, data.today) : [];
  const activeCount = holidays.filter((h) => h.active).length;

  const addOfficial = async () => {
    setLoadingOfficial(true);
    let added = 0;
    try {
      for (const holiday of missing) {
        await createHoliday.mutateAsync({ ...holiday, type: 'official' });
        added += 1;
      }
      toast.success(
        added === 1 ? 'Se agregó 1 día de ley' : `Se agregaron ${added} días de ley de ${shownYear}`,
      );
    } catch (err) {
      toast.error(
        apiErrorMessage(err, 'No se pudieron agregar todos los días de ley.') +
          (added > 0 ? ` Se agregaron ${added}.` : ''),
      );
    } finally {
      setLoadingOfficial(false);
    }
  };

  const toggle = async (holiday: Holiday) => {
    try {
      await updateHoliday.mutateAsync({ id: holiday.id, input: { active: !holiday.active } });
      toast.success(holiday.active ? 'Festivo desactivado' : 'Festivo activado');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudo cambiar el festivo.'));
    }
  };

  const columns: DataTableColumn<Holiday>[] = [
    {
      key: 'date',
      header: 'Día',
      render: (h) => (
        <p className="text-sm font-medium first-letter:uppercase">
          {longDate(holidayDateIn(h, shownYear))}
        </p>
      ),
    },
    { key: 'name', header: 'Festivo', cellClassName: 'text-sm', render: (h) => h.name },
    {
      key: 'type',
      header: 'Tipo',
      cellClassName: 'text-sm text-muted-foreground',
      render: (h) => (
        <span>
          {HOLIDAY_TYPE_LABELS[h.type as HolidayType] ?? h.type}
          {h.recurring ? ' · cada año' : ''}
        </span>
      ),
    },
    {
      key: 'state',
      header: 'Estado',
      render: (h) =>
        h.active ? (
          <Badge variant="success">Cuenta</Badge>
        ) : (
          <Badge variant="secondary">Desactivado</Badge>
        ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: '',
            cellClassName: 'text-right',
            render: (h: Holiday) =>
              h.editable ? (
                <div className="flex justify-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setFormTarget({ holiday: h, year: shownYear, today: data.today })}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={updateHoliday.isPending}
                    onClick={() => void toggle(h)}
                  >
                    {h.active ? 'Desactivar' : 'Activar'}
                  </Button>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {h.recurring ? 'Fijo' : 'Ya pasó'}
                </span>
              ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Días festivos</h2>
          <p className="text-sm text-muted-foreground">
            Un festivo no se descuenta de las vacaciones ni cuenta como falta en la asistencia.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-9 w-9"
              aria-label="Año anterior"
              disabled={isFetching}
              onClick={() => setYear(shownYear - 1)}
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </Button>
            <span className="min-w-[3.5rem] text-center text-sm font-semibold tabular-nums">
              {shownYear}
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-9 w-9"
              aria-label="Año siguiente"
              disabled={isFetching}
              onClick={() => setYear(shownYear + 1)}
            >
              <ChevronRightIcon className="h-4 w-4" />
            </Button>
          </div>
          {canManage && (
            <Button
              type="button"
              onClick={() => setFormTarget({ holiday: null, year: shownYear, today: data.today })}
            >
              <PlusIcon className="mr-1.5 h-4 w-4" />
              Agregar festivo
            </Button>
          )}
        </div>
      </div>

      {activeCount === 0 && (
        <Notice>
          No hay días festivos de {shownYear}: las vacaciones y la asistencia de ese año no
          descontarán ninguno.
        </Notice>
      )}

      {missing.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
          <p>
            {missing.length === 1 ? 'Falta 1 descanso' : `Faltan ${missing.length} descansos`} de ley
            de {shownYear}: {missing.map((h) => `${shortDate(h.date).slice(0, 5)} ${h.name}`).join(', ')}.
          </p>
          <Button
            type="button"
            size="sm"
            disabled={loadingOfficial}
            onClick={() => void addOfficial()}
          >
            {loadingOfficial && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Agregar los de ley
          </Button>
        </div>
      )}

      <DataTable
        columns={columns}
        data={holidays}
        getRowKey={(h) => h.id}
        minWidthClassName="min-w-[640px]"
        emptyState={
          <div className="py-8 text-center">
            <p className="text-sm font-medium">Sin festivos de {shownYear}</p>
          </div>
        }
      />

      <p className="text-xs text-muted-foreground">
        Solo se agregan o cambian festivos de fechas futuras. Los que ya pasaron y los que se
        repiten cada año no se tocan aquí porque ya contaron en la asistencia y en periodos
        cerrados: cualquier corrección se pide a Sistemas. Los días de ley son los del artículo 74
        de la Ley Federal del Trabajo; la jornada electoral y los días que da la empresa se agregan
        a mano.
      </p>

      <HolidayFormDialog target={formTarget} onClose={() => setFormTarget(null)} />
    </div>
  );
}

function HolidayFormDialog({
  target,
  onClose,
}: {
  target: HolidayFormTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {target && (
          <HolidayForm key={target.holiday?.id ?? 'nuevo'} target={target} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function HolidayForm({ target, onClose }: { target: HolidayFormTarget; onClose: () => void }) {
  const { holiday, today } = target;
  const [date, setDate] = useState(holiday?.date ?? '');
  const [name, setName] = useState(holiday?.name ?? '');
  const [type, setType] = useState<HolidayType>(
    HOLIDAY_TYPES.includes(holiday?.type as HolidayType) ? (holiday?.type as HolidayType) : 'company',
  );
  const [touched, setTouched] = useState(false);
  const create = useCreateHoliday();
  const update = useUpdateHoliday();
  const pending = create.isPending || update.isPending;

  const error = !date
    ? 'Elige el día.'
    : date <= today
      ? 'Solo se pueden registrar festivos de fechas futuras.'
      : name.trim().length < 3
        ? 'Escribe el nombre del festivo.'
        : null;

  const submit = async () => {
    setTouched(true);
    if (error) return;
    try {
      if (holiday) {
        await update.mutateAsync({ id: holiday.id, input: { date, name: name.trim(), type } });
        toast.success('Festivo actualizado');
      } else {
        await create.mutateAsync({ date, name: name.trim(), type });
        toast.success('Festivo agregado', { description: longDate(date) });
      }
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudo guardar el festivo.'));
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
        <DialogTitle>{holiday ? 'Editar festivo' : 'Agregar festivo'}</DialogTitle>
        <DialogDescription>
          Ese día deja de descontarse de las vacaciones y de contar como falta.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="holiday-date">Día</Label>
        <Input
          id="holiday-date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="sm:max-w-[12rem]"
        />
        {date && <p className="text-xs text-muted-foreground first-letter:uppercase">{longDate(date)}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="holiday-name">Nombre</Label>
        <Input
          id="holiday-name"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Ej.: Viernes Santo"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="holiday-type">Tipo</Label>
        <Select value={type} onValueChange={(value) => setType(value as HolidayType)}>
          <SelectTrigger id="holiday-type" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HOLIDAY_TYPES.map((option) => (
              <SelectItem key={option} value={option}>
                {HOLIDAY_TYPE_LABELS[option]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {touched && error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Cerrar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Guardar
        </Button>
      </DialogFooter>
    </form>
  );
}
