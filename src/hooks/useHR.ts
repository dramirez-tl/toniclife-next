// hooks/useHR.ts - React Query del módulo de RRHH.
//
// Convención del repo: los toasts se disparan en la página, no aquí.

import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { hrService as hrApi } from '@/services/hr.service';
import type {
  EmployeeQuery,
  CreateEmployeeDto,
  UpdateEmployeeDto,
  CreateDepartmentDto,
  UpdateDepartmentDto,
  CreateWorkScheduleDto,
  UpdateWorkScheduleDto,
  AttendanceQuery,
  AttendanceDayQuery,
  AttendanceOverviewQuery,
  ManualAttendanceInput,
  CorrectAttendanceInput,
  LeaveQuery,
  CreateLeaveInput,
  VacationQuery,
  CreateVacationDto,
  ReviewVacationDto,
  VacationRule,
  SaveVacationBalanceInput,
  RegisterVacationInput,
  VacationBalancesQuery,
  CreateHolidayInput,
  UpdateHolidayInput,
  ExpenseQuery,
  CreateExpenseDto,
  UpdateExpenseDto,
  ExpenseItemDto,
  ReviewExpenseDto,
} from '@/types/hr';

// Query keys
export const hrKeys = {
  all: ['hr'] as const,
  dashboard: () => [...hrKeys.all, 'dashboard'] as const,
  employees: () => [...hrKeys.all, 'employees'] as const,
  employeeList: (query: EmployeeQuery) => [...hrKeys.employees(), 'list', query] as const,
  employee: (id: string) => [...hrKeys.employees(), id] as const,
  employeeAttendance: (id: string, query: Record<string, unknown>) =>
    [...hrKeys.employees(), id, 'attendance', query] as const,
  // Cuelga de employees() para que invalidar el expediente también la refresque.
  employeeBadgeDeliveries: (id: string) =>
    [...hrKeys.employees(), id, 'badge-deliveries'] as const,
  myEmployee: () => [...hrKeys.employees(), 'me'] as const,
  workSchedules: (includeInactive: boolean) =>
    [...hrKeys.all, 'work-schedules', includeInactive] as const,
  attendance: () => [...hrKeys.all, 'attendance'] as const,
  attendanceList: (query: AttendanceQuery) => [...hrKeys.attendance(), 'list', query] as const,
  attendanceDay: (query: AttendanceDayQuery) => [...hrKeys.attendance(), 'day', query] as const,
  attendanceOverview: (query: AttendanceOverviewQuery) =>
    [...hrKeys.attendance(), 'overview', query] as const,
  leaves: () => [...hrKeys.all, 'leaves'] as const,
  leaveTypes: () => [...hrKeys.leaves(), 'types'] as const,
  leaveList: (query: LeaveQuery) => [...hrKeys.leaves(), 'list', query] as const,
  leave: (id: string) => [...hrKeys.leaves(), id] as const,
  vacations: () => [...hrKeys.all, 'vacations'] as const,
  vacationList: (query: VacationQuery) => [...hrKeys.vacations(), 'list', query] as const,
  vacation: (id: string) => [...hrKeys.vacations(), id] as const,
  // Cuelgan de vacations(): al registrar, autorizar o cancelar se refresca todo.
  vacationSummary: (employeeId: string) =>
    [...hrKeys.vacations(), 'summary', employeeId] as const,
  vacationQuote: (employeeId: string, startDate: string, endDate: string) =>
    [...hrKeys.vacations(), 'quote', employeeId, startDate, endDate] as const,
  vacationPrint: (id: string) => [...hrKeys.vacations(), 'print', id] as const,
  vacationBalances: (query: VacationBalancesQuery) =>
    [...hrKeys.vacations(), 'balances', query] as const,
  vacationRules: () => [...hrKeys.vacations(), 'rules'] as const,
  holidays: (year: number | undefined) => [...hrKeys.vacations(), 'holidays', year ?? 0] as const,
  // Organigrama: la llave 'org' cubre directores y el árbol completo, para
  // poder invalidar de un golpe al cambiar un jefe, un país o un supervisor.
  org: () => [...hrKeys.all, 'org'] as const,
  orgChart: (includeInactive: boolean) =>
    [...hrKeys.all, 'org', 'chart', includeInactive] as const,
  expenses: () => [...hrKeys.all, 'expenses'] as const,
  expenseList: (query: ExpenseQuery) => [...hrKeys.expenses(), 'list', query] as const,
  expense: (id: string) => [...hrKeys.expenses(), id] as const,
};

// ================================
// PANEL
// ================================

/** Tarjetas del panel principal de RRHH (GET /hr/dashboard). */
export function useHrDashboard() {
  return useQuery({
    queryKey: hrKeys.dashboard(),
    queryFn: () => hrApi.getDashboard(),
    staleTime: 2 * 60 * 1000,
  });
}

// ================================
// EMPLEADOS
// ================================

export function useEmployees(query: EmployeeQuery = {}) {
  return useQuery({
    queryKey: hrKeys.employeeList(query),
    queryFn: () => hrApi.listEmployees(query),
    // Sin esto la página se desmonta con cada tecla de la búsqueda y el input
    // pierde el foco.
    placeholderData: keepPreviousData,
    staleTime: 2 * 60 * 1000,
  });
}

export function useEmployee(id: string) {
  return useQuery({
    queryKey: hrKeys.employee(id),
    queryFn: () => hrApi.getEmployeeById(id),
    enabled: !!id,
    staleTime: 60 * 1000,
  });
}

export function useMyEmployee() {
  return useQuery({
    queryKey: hrKeys.myEmployee(),
    queryFn: () => hrApi.getMyEmployee(),
    staleTime: 10 * 60 * 1000,
  });
}

/**
 * Calendario de asistencia del mes de un empleado ('YYYY-MM'). La llave cuelga
 * de employeeAttendance para que corregir una checada también lo refresque.
 */
export function useEmployeeAttendanceCalendar(id: string, month: string) {
  return useQuery({
    queryKey: hrKeys.employeeAttendance(id, { calendar: month }),
    queryFn: () => hrApi.getEmployeeAttendanceCalendar(id, month),
    enabled: !!id && !!month,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** Checadas de un empleado (para la pestaña Asistencia del expediente). */
export function useEmployeeAttendance(
  id: string,
  query: { from?: string; to?: string; page?: number; limit?: number } = {},
) {
  return useQuery({
    queryKey: hrKeys.employeeAttendance(id, query),
    queryFn: () => hrApi.getEmployeeAttendance(id, query),
    enabled: !!id,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

function useInvalidateEmployees() {
  const queryClient = useQueryClient();
  return (id?: string) => {
    void queryClient.invalidateQueries({ queryKey: hrKeys.employees() });
    void queryClient.invalidateQueries({ queryKey: hrKeys.dashboard() });
    if (id) void queryClient.invalidateQueries({ queryKey: hrKeys.employee(id) });
    // Cambiar supervisor/departamento redibuja el organigrama.
    void queryClient.invalidateQueries({ queryKey: hrKeys.org() });
  };
}

export function useCreateEmployee() {
  const invalidate = useInvalidateEmployees();
  return useMutation({
    mutationFn: (data: CreateEmployeeDto) => hrApi.createEmployee(data),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateEmployee() {
  const invalidate = useInvalidateEmployees();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateEmployeeDto }) =>
      hrApi.updateEmployee(id, data),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useUploadEmployeePhoto() {
  const invalidate = useInvalidateEmployees();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) =>
      hrApi.uploadEmployeePhoto(id, file),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useDeleteEmployeePhoto() {
  const invalidate = useInvalidateEmployees();
  return useMutation({
    mutationFn: (id: string) => hrApi.deleteEmployeePhoto(id),
    onSuccess: (_, id) => invalidate(id),
  });
}

/** Genera (o repone con regenerate) el código del gafete. */
export function useGenerateBadge() {
  const invalidate = useInvalidateEmployees();
  return useMutation({
    mutationFn: ({ id, regenerate }: { id: string; regenerate?: boolean }) =>
      hrApi.generateBadge(id, regenerate ?? false),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useMarkBadgePrinted() {
  const invalidate = useInvalidateEmployees();
  return useMutation({
    mutationFn: (id: string) => hrApi.markBadgePrinted(id),
    onSuccess: (_, id) => invalidate(id),
  });
}

/** Entregas de la credencial del expediente (app Tonic Life), para la pestaña Gafete. */
export function useEmployeeBadgeDeliveries(id: string) {
  return useQuery({
    queryKey: hrKeys.employeeBadgeDeliveries(id),
    queryFn: () => hrApi.getEmployeeBadgeDeliveries(id),
    enabled: !!id,
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });
}

/** Carga masiva de expedientes (dryRun = vista previa). */
export function useImportEmployees() {
  const invalidate = useInvalidateEmployees();
  return useMutation({
    mutationFn: ({ file, dryRun }: { file: File; dryRun: boolean }) =>
      hrApi.importEmployees(file, dryRun),
    onSuccess: (_, { dryRun }) => {
      if (!dryRun) invalidate();
    },
  });
}

// ================================
// HORARIOS (4 tiempos)
// ================================

export function useWorkSchedules(includeInactive = false) {
  return useQuery({
    queryKey: hrKeys.workSchedules(includeInactive),
    queryFn: () => hrApi.getWorkSchedules(includeInactive),
    staleTime: 5 * 60 * 1000,
  });
}

function useInvalidateWorkSchedules() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [...hrKeys.all, 'work-schedules'] });
    void queryClient.invalidateQueries({ queryKey: hrKeys.employees() });
    void queryClient.invalidateQueries({ queryKey: hrKeys.dashboard() });
  };
}

export function useCreateWorkSchedule() {
  const invalidate = useInvalidateWorkSchedules();
  return useMutation({
    mutationFn: (data: CreateWorkScheduleDto) => hrApi.createWorkSchedule(data),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateWorkSchedule() {
  const invalidate = useInvalidateWorkSchedules();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateWorkScheduleDto }) =>
      hrApi.updateWorkSchedule(id, data),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteWorkSchedule() {
  const invalidate = useInvalidateWorkSchedules();
  return useMutation({
    mutationFn: (id: string) => hrApi.deleteWorkSchedule(id),
    onSuccess: () => invalidate(),
  });
}

// ================================
// DEPARTAMENTOS
// ================================

export function useDepartments() {
  return useQuery({
    queryKey: [...hrKeys.all, 'departments'] as const,
    queryFn: () => hrApi.getDepartments(),
    staleTime: 10 * 60 * 1000,
  });
}

// Lista de gestión (incluye inactivos + conteos de uso).
export function useManageDepartments(includeInactive = true) {
  return useQuery({
    queryKey: [...hrKeys.all, 'departments', 'manage', includeInactive] as const,
    queryFn: () => hrApi.getDepartments(includeInactive),
    staleTime: 2 * 60 * 1000,
  });
}

function useInvalidateDepartments() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [...hrKeys.all, 'departments'] });
    // Jefe, subjefe y país del departamento son nodos del organigrama.
    void queryClient.invalidateQueries({ queryKey: hrKeys.org() });
  };
}

export function useCreateDepartment() {
  const invalidate = useInvalidateDepartments();
  return useMutation({
    mutationFn: (data: CreateDepartmentDto) => hrApi.createDepartment(data),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateDepartment() {
  const invalidate = useInvalidateDepartments();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateDepartmentDto }) =>
      hrApi.updateDepartment(id, data),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteDepartment() {
  const invalidate = useInvalidateDepartments();
  return useMutation({
    mutationFn: (id: string) => hrApi.deleteDepartment(id),
    onSuccess: () => invalidate(),
  });
}

// ================================
// ORGANIGRAMA — DIRECTORES GENERALES POR PAÍS
// ================================

export function useOrgDirectors() {
  return useQuery({
    queryKey: [...hrKeys.all, 'org', 'directors'] as const,
    queryFn: () => hrApi.getOrgDirectors(),
    staleTime: 2 * 60 * 1000,
  });
}

/**
 * Organigrama completo (una sola consulta). `includeInactive` trae también
 * bajas e inactivos ("Incluir bajas" de la barra).
 */
export function useOrgChart(includeInactive = false) {
  return useQuery({
    queryKey: hrKeys.orgChart(includeInactive),
    queryFn: () => hrApi.getOrgChart(includeInactive),
    // Al prender/apagar "Incluir bajas" el árbol no debe parpadear en blanco.
    placeholderData: keepPreviousData,
    staleTime: 2 * 60 * 1000,
  });
}

export function useSetOrgDirector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ countryId, userId }: { countryId: string; userId: string | null }) =>
      hrApi.setOrgDirector(countryId, userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: hrKeys.org() }),
  });
}

// ================================
// ASISTENCIA (CHECADOR)
// ================================

/** Bitácora de toques del checador (paginada). */
export function useAttendance(query: AttendanceQuery = {}) {
  return useQuery({
    queryKey: hrKeys.attendanceList(query),
    queryFn: () => hrApi.getAttendance(query),
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** Resumen de un día: un renglón por empleado, con retardos y faltas. */
export function useAttendanceDay(query: AttendanceDayQuery = {}, enabled = true) {
  return useQuery({
    queryKey: hrKeys.attendanceDay(query),
    queryFn: () => hrApi.getAttendanceDay(query),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/**
 * Calendario general del mes (todos los colaboradores). La llave cuelga de
 * `attendance` para que una captura manual o una corrección también lo refresque.
 */
export function useAttendanceOverview(query: AttendanceOverviewQuery) {
  return useQuery({
    queryKey: hrKeys.attendanceOverview(query),
    queryFn: () => hrApi.getAttendanceOverview(query),
    enabled: !!query.month,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** Captura manual de RRHH (hr:manage). Los toasts se disparan en la página. */
export function useManualAttendance() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ManualAttendanceInput) => hrApi.registerManualAttendance(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: hrKeys.attendance() });
      void queryClient.invalidateQueries({ queryKey: hrKeys.dashboard() });
    },
  });
}

/**
 * Corrección de una checada ya registrada (hr:manage). Los toasts se disparan
 * en la página.
 */
export function useCorrectAttendance() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CorrectAttendanceInput }) =>
      hrApi.correctAttendance(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: hrKeys.attendance() });
      void queryClient.invalidateQueries({ queryKey: hrKeys.dashboard() });
      // La pestaña Asistencia del expediente usa otra llave (employeeAttendance,
      // cuelga de employees()): se refrescan las de cualquier empleado, sin
      // depender de lo que traiga la respuesta.
      void queryClient.invalidateQueries({
        queryKey: hrKeys.employees(),
        predicate: (query) => query.queryKey[3] === 'attendance',
      });
    },
  });
}

// ================================
// PERMISOS DE RRHH (mig 232)
// ================================

/** Catálogo de tipos de permiso: no cambia mientras la página está abierta. */
export function useLeaveTypes(enabled = true) {
  return useQuery({
    queryKey: hrKeys.leaveTypes(),
    queryFn: () => hrApi.getLeaveTypes(),
    enabled,
    staleTime: Infinity,
  });
}

export function useLeaves(query: LeaveQuery = {}, enabled = true) {
  return useQuery({
    queryKey: hrKeys.leaveList(query),
    queryFn: () => hrApi.listLeaves(query),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });
}

export function useLeave(id: string) {
  return useQuery({
    queryKey: hrKeys.leave(id),
    queryFn: () => hrApi.getLeave(id),
    enabled: !!id,
  });
}

/**
 * Un permiso cambia cómo se califica un día: se refrescan los permisos, el
 * calendario general (attendance) y el calendario de cualquier expediente
 * (cuelga de employees(), igual que al corregir una checada).
 */
function useInvalidateLeaves() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: hrKeys.leaves() });
    void queryClient.invalidateQueries({ queryKey: hrKeys.attendance() });
    void queryClient.invalidateQueries({
      queryKey: hrKeys.employees(),
      predicate: (query) => query.queryKey[3] === 'attendance',
    });
  };
}

/** Dar un permiso (hr:manage). Los toasts se disparan en el formulario. */
export function useCreateLeave() {
  const invalidate = useInvalidateLeaves();
  return useMutation({
    mutationFn: (input: CreateLeaveInput) => hrApi.createLeave(input),
    onSuccess: invalidate,
  });
}

/** Cancelar un permiso (hr:manage). */
export function useCancelLeave() {
  const invalidate = useInvalidateLeaves();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => hrApi.cancelLeave(id, reason),
    onSuccess: invalidate,
  });
}

// ================================
// VACACIONES
// ================================

export function useVacations(query: VacationQuery = {}) {
  return useQuery({
    queryKey: hrKeys.vacationList(query),
    queryFn: () => hrApi.listVacations(query),
    placeholderData: keepPreviousData,
    staleTime: 2 * 60 * 1000,
  });
}

export function useVacation(id: string) {
  return useQuery({
    queryKey: hrKeys.vacation(id),
    queryFn: () => hrApi.getVacation(id),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Las vacaciones cambian saldos, solicitudes y cómo se lee el día en la
 * asistencia: se refresca todo lo de vacaciones, el panel, el calendario
 * general y el calendario de cualquier expediente.
 */
function useInvalidateVacations() {
  const queryClient = useQueryClient();
  return (id?: string) => {
    void queryClient.invalidateQueries({ queryKey: hrKeys.vacations() });
    void queryClient.invalidateQueries({ queryKey: hrKeys.dashboard() });
    void queryClient.invalidateQueries({ queryKey: hrKeys.attendance() });
    void queryClient.invalidateQueries({
      queryKey: hrKeys.employees(),
      predicate: (query) => query.queryKey[3] === 'attendance',
    });
    if (id) void queryClient.invalidateQueries({ queryKey: hrKeys.vacation(id) });
  };
}

export function useCreateVacation() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: (data: CreateVacationDto) => hrApi.createVacationRequest(data),
    onSuccess: () => invalidate(),
  });
}

export function useApproveVacation() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ReviewVacationDto }) =>
      hrApi.approveVacation(id, data),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useRejectVacation() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      hrApi.rejectVacation(id, reason),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useCancelVacation() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      hrApi.cancelVacation(id, reason),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

// ---- Vacaciones por periodo (mig 233) ----

/** Saldos por periodo y solicitudes de una persona. */
export function useVacationSummary(employeeId: string, enabled = true) {
  return useQuery({
    queryKey: hrKeys.vacationSummary(employeeId),
    queryFn: () => hrApi.getVacationSummary(employeeId),
    enabled: enabled && !!employeeId,
    staleTime: 60 * 1000,
  });
}

/** Días que se descuentan en un rango y día de regreso (no guarda nada). */
export function useVacationQuote(employeeId: string, startDate: string, endDate: string) {
  const valid = !!employeeId && !!startDate && !!endDate && startDate <= endDate;
  return useQuery({
    queryKey: hrKeys.vacationQuote(employeeId, startDate, endDate),
    queryFn: () => hrApi.getVacationQuote(employeeId, startDate, endDate),
    enabled: valid,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
    retry: false,
  });
}

/** Datos de la «Solicitud y constancia de vacaciones» de una solicitud. */
export function useVacationPrintData(requestId: string | null) {
  return useQuery({
    queryKey: hrKeys.vacationPrint(requestId ?? ''),
    queryFn: () => hrApi.getVacationPrintData(requestId as string),
    enabled: !!requestId,
    staleTime: 30 * 1000,
  });
}

export function useVacationBalances(query: VacationBalancesQuery = {}, enabled = true) {
  return useQuery({
    queryKey: hrKeys.vacationBalances(query),
    queryFn: () => hrApi.listVacationBalances(query),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

export function useVacationRules(enabled = true) {
  return useQuery({
    queryKey: hrKeys.vacationRules(),
    queryFn: () => hrApi.getVacationRules(),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useHolidays(year: number | undefined, enabled = true) {
  return useQuery({
    queryKey: hrKeys.holidays(year),
    queryFn: () => hrApi.listHolidays(year),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
  });
}

/** RRHH confirma o corrige el saldo de un periodo (hr:manage). */
export function useSaveVacationBalance() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: ({
      employeeId,
      periodYear,
      input,
    }: {
      employeeId: string;
      periodYear: number;
      input: SaveVacationBalanceInput;
    }) => hrApi.saveVacationBalance(employeeId, periodYear, input),
    onSuccess: () => invalidate(),
  });
}

/** RRHH registra las vacaciones de una persona (hr:manage). */
export function useRegisterVacation() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: ({ employeeId, input }: { employeeId: string; input: RegisterVacationInput }) =>
      hrApi.registerVacation(employeeId, input),
    onSuccess: () => invalidate(),
  });
}

export function useSaveVacationRules() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: (rules: VacationRule[]) => hrApi.saveVacationRules(rules),
    onSuccess: () => invalidate(),
  });
}

/** Un festivo cambia cuántos días descuentan las vacaciones y cómo se lee el día. */
export function useCreateHoliday() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: (input: CreateHolidayInput) => hrApi.createHoliday(input),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateHoliday() {
  const invalidate = useInvalidateVacations();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateHolidayInput }) =>
      hrApi.updateHoliday(id, input),
    onSuccess: () => invalidate(),
  });
}

// ================================
// VIÁTICOS
// ================================
//
// /hr/expenses NO existe en el API: estos hooks solo los usa la pantalla de
// Viáticos, que está oculta del menú hasta que haya backend. El panel de RRHH
// ya NO depende de ellos.

export function useExpenses(query: ExpenseQuery = {}) {
  return useQuery({
    queryKey: hrKeys.expenseList(query),
    queryFn: () => hrApi.listExpenses(query),
    staleTime: 2 * 60 * 1000,
    retry: false,
  });
}

export function useExpense(id: string) {
  return useQuery({
    queryKey: hrKeys.expense(id),
    queryFn: () => hrApi.getExpense(id),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

function useInvalidateExpenses() {
  const queryClient = useQueryClient();
  return (id?: string) => {
    void queryClient.invalidateQueries({ queryKey: hrKeys.expenses() });
    if (id) void queryClient.invalidateQueries({ queryKey: hrKeys.expense(id) });
  };
}

export function useCreateExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: (data: CreateExpenseDto) => hrApi.createExpense(data),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateExpenseDto }) =>
      hrApi.updateExpense(id, data),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useAddExpenseItem() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ expenseId, data }: { expenseId: string; data: ExpenseItemDto }) =>
      hrApi.addExpenseItem(expenseId, data),
    onSuccess: (_, { expenseId }) => invalidate(expenseId),
  });
}

export function useRemoveExpenseItem() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ expenseId, itemId }: { expenseId: string; itemId: string }) =>
      hrApi.removeExpenseItem(expenseId, itemId),
    onSuccess: (_, { expenseId }) => invalidate(expenseId),
  });
}

export function useSubmitExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: (id: string) => hrApi.submitExpense(id),
    onSuccess: (_, id) => invalidate(id),
  });
}

export function useApproveExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ReviewExpenseDto }) =>
      hrApi.approveExpense(id, data),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useVerifyExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: ReviewExpenseDto }) =>
      hrApi.verifyExpense(id, data),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useRefundExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, refundReference }: { id: string; refundReference?: string }) =>
      hrApi.refundExpense(id, refundReference),
    onSuccess: (_, { id }) => invalidate(id),
  });
}

export function useRejectExpense() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      hrApi.rejectExpense(id, reason),
    onSuccess: (_, { id }) => invalidate(id),
  });
}
