// hr.ts - Tipos del módulo de Recursos Humanos (expediente, checador,
// horarios, vacaciones y viáticos).
//
// Convención: el API de RRHH responde en camelCase (el service ya no traduce
// snake_case salvo en vacaciones, que sigue devolviendo la fila cruda) y los
// enums viajan en MINÚSCULAS, igual que los CHECK de la base.

import type { BadgeVariant } from './asset';

// ================================
// ENUMS
// ================================

export const EMPLOYEE_STATUSES = [
  'active',
  'inactive',
  'on_leave',
  'terminated',
] as const;

export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
  on_leave: 'En vacaciones',
  terminated: 'Baja',
};

export const EMPLOYEE_STATUS_VARIANTS: Record<EmployeeStatus, BadgeVariant> = {
  active: 'success',
  inactive: 'secondary',
  on_leave: 'warning',
  terminated: 'destructive',
};

/**
 * Tipo de colaborador. Decisión del cliente (17-sep-2026): habrá expedientes
 * dados de alta SOLO para control de RRHH (sin cuenta de acceso), y no todos
 * están en la nómina de Aspel NOI.
 */
export const EMPLOYMENT_TYPES = [
  'nomina',
  'externo',
  'honorarios',
  'practicante',
] as const;

export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  nomina: 'Nómina',
  externo: 'Externo',
  honorarios: 'Honorarios',
  practicante: 'Practicante',
};

export const EMPLOYMENT_TYPE_VARIANTS: Record<EmploymentType, BadgeVariant> = {
  nomina: 'default',
  externo: 'info',
  honorarios: 'warning',
  practicante: 'secondary',
};

/** De dónde salió/actualizó el expediente. */
export type SyncSource = 'manual' | 'csv' | 'noi';

/** Catalogos con CHECK en employees (los llena la sync con Aspel NOI); el valor crudo es el respaldo. */
export const EMPLOYEE_GENDER_LABELS: Record<string, string> = {
  male: 'Masculino',
  female: 'Femenino',
  other: 'Otro',
};
export const MARITAL_STATUS_LABELS: Record<string, string> = {
  single: 'Soltero(a)',
  married: 'Casado(a)',
  divorced: 'Divorciado(a)',
  widowed: 'Viudo(a)',
  other: 'Otro',
};
export const CONTRACT_TYPE_LABELS: Record<string, string> = {
  permanent: 'Indeterminado (planta)',
  temporary: 'Temporal / por obra o tiempo',
  trial_period: 'Periodo de prueba',
  initial_training: 'Capacitación inicial',
};
export const SALARY_TYPE_LABELS: Record<string, string> = {
  daily: 'Diario',
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
};
export const TERMINATION_REASON_LABELS: Record<string, string> = {
  resignation: 'Separación voluntaria',
  termination: 'Rescisión / despido',
  mutual_agreement: 'Mutuo acuerdo',
  retirement: 'Jubilación o pensión',
  death: 'Defunción',
  contract_end: 'Término de contrato',
  abandonment: 'Abandono / ausentismo',
};

export const SYNC_SOURCE_LABELS: Record<SyncSource, string> = {
  manual: 'Captura manual',
  csv: 'Carga CSV',
  noi: 'Aspel NOI',
};

export type VacationStatus =
  | 'draft'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export const VACATION_STATUS_LABELS: Record<VacationStatus, string> = {
  draft: 'Borrador',
  pending: 'Pendiente',
  approved: 'Aprobada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
};

export const VACATION_STATUS_VARIANTS: Record<VacationStatus, BadgeVariant> = {
  draft: 'secondary',
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
  cancelled: 'secondary',
};

export type ExpenseStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'VERIFIED'
  | 'REFUNDED';

export type ExpenseCategory =
  | 'TRANSPORTATION'
  | 'LODGING'
  | 'MEALS'
  | 'SUPPLIES'
  | 'OTHER';

// ================================
// HORARIOS (4 tiempos)
// ================================
//
// Cada empleado tiene un horario de CUATRO tiempos: entrada, salida a comer,
// regreso de comer y salida, con tolerancias. Con eso el resumen del día del
// checador calcula retardos, comida excedida, salida anticipada y faltas.

/** Días laborables en ISO: 1 = lunes … 7 = domingo. */
export const WORK_DAYS: { value: number; short: string; abbr: string; label: string }[] = [
  { value: 1, short: 'L', abbr: 'Lun', label: 'Lunes' },
  { value: 2, short: 'M', abbr: 'Mar', label: 'Martes' },
  { value: 3, short: 'M', abbr: 'Mié', label: 'Miércoles' },
  { value: 4, short: 'J', abbr: 'Jue', label: 'Jueves' },
  { value: 5, short: 'V', abbr: 'Vie', label: 'Viernes' },
  { value: 6, short: 'S', abbr: 'Sáb', label: 'Sábado' },
  { value: 7, short: 'D', abbr: 'Dom', label: 'Domingo' },
];

/**
 * Cómo se toma la comida (decisión del cliente, 17-sep-2026):
 * - 'flexible': cada quien la toma cuando quiera, con una duración máxima.
 * - 'fixed': hora fija de salida y regreso.
 */
export type WorkScheduleBreakMode = 'flexible' | 'fixed';

export const WORK_SCHEDULE_BREAK_MODE_LABELS: Record<WorkScheduleBreakMode, string> = {
  flexible: 'Libre',
  fixed: 'Fija',
};

/**
 * Excepción de UN día de la semana (decisión del cliente, 17-sep-2026: en
 * corporativo los sábados son de 9:00 a 14:00, sin comida).
 *
 * Lo que no venga aquí hereda del horario base; en un día con excepción la
 * comida SIEMPRE es libre con esa duración (0 = ese día no hay comida) y las
 * tolerancias son las del horario base.
 */
export interface WorkScheduleDayOverride {
  /** 'HH:MM' */
  checkInTime?: string;
  /** 'HH:MM' */
  checkOutTime?: string;
  /** Duración MÁXIMA de la comida ese día (0 = sin comida). */
  breakMinutes?: number;
}

/**
 * Excepciones por día ISO: la llave es '1'..'7' (1 = lunes … 7 = domingo) y
 * solo puede ser un día laborable del propio horario.
 */
export type WorkScheduleDayOverrides = Record<string, WorkScheduleDayOverride>;

export interface WorkSchedule {
  id: string;
  code: string;
  name: string;
  /** 'HH:MM' */
  checkInTime: string;
  /** null cuando la comida es libre (solo aplica con breakMode = 'fixed'). */
  breakOutTime: string | null;
  breakInTime: string | null;
  checkOutTime: string;
  breakMode: WorkScheduleBreakMode;
  /** Duración MÁXIMA de la comida en minutos (base del excedente). */
  breakMinutes: number;
  lateToleranceMinutes: number;
  breakToleranceMinutes: number;
  /** ISO: 1 = lunes … 7 = domingo. */
  workDays: number[];
  /** Excepciones por día (objeto vacío si el horario es igual todos los días). */
  dayOverrides: WorkScheduleDayOverrides;
  /** null = horario global (sirve para cualquier sucursal). */
  branchId: string | null;
  branchName?: string | null;
  /**
   * Zona horaria en que están las horas del horario (mig 227). null = la de la
   * sucursal donde se checa. Con zona, retardos y faltas se miden en esa zona.
   */
  timezone?: string | null;
  isActive: boolean;
  /** Empleados activos con este horario asignado. */
  employeesCount?: number;
}

/** El horario asignado, como viene en el expediente. */
export interface WorkScheduleSummary {
  id: string;
  code: string;
  name: string;
  checkInTime: string;
  breakOutTime: string | null;
  breakInTime: string | null;
  checkOutTime: string;
  breakMode: WorkScheduleBreakMode;
  breakMinutes: number;
  lateToleranceMinutes: number;
  breakToleranceMinutes: number;
  workDays: number[];
  dayOverrides: WorkScheduleDayOverrides;
}

export interface CreateWorkScheduleDto {
  code: string;
  name: string;
  checkInTime: string;
  /** Solo con breakMode = 'fixed'; null/omitido cuando la comida es libre. */
  breakOutTime?: string | null;
  breakInTime?: string | null;
  checkOutTime: string;
  breakMode?: WorkScheduleBreakMode;
  breakMinutes?: number;
  lateToleranceMinutes?: number;
  breakToleranceMinutes?: number;
  workDays?: number[];
  /** Reemplaza TODAS las excepciones: mandar {} las borra. */
  dayOverrides?: WorkScheduleDayOverrides;
  branchId?: string | null;
  /** Zona horaria del horario; null = la de la sucursal donde se checa. */
  timezone?: string | null;
}

export type UpdateWorkScheduleDto = Partial<CreateWorkScheduleDto> & {
  isActive?: boolean;
};

// ================================
// EMPLEADOS
// ================================

/** Renglón del listado de empleados (GET /hr/employees). */
export interface Employee {
  id: string;
  employeeNumber: string;
  /** Número de nómina en Aspel NOI. null si no está en NOI. */
  noiNumber: string | null;
  /**
   * "Código checador sistema legacy": con el que checaba en el sistema anterior
   * (mig 213). null si no se ha capturado o si falta aplicar la migración.
   */
  legacyCheckerCode?: string | null;
  /** Código del GAFETE (distinto del número de checador). */
  badgeCode: string | null;
  /** Lo que RRHH eligió para la credencial (null = no eligió). Mig 153. */
  badgeName?: string | null;
  /** Lo que se imprime en la credencial: badgeName o primer nombre + paterno. */
  badgeDisplayName?: string | null;
  employmentType: EmploymentType;
  /** true si el expediente tiene cuenta de usuario ligada. */
  hasSystemAccess: boolean;
  /**
   * users.id de la cuenta ligada (null en un expediente solo de RRHH).
   * Lo consume la asignación de activos/insumos, que se hace a un USUARIO.
   */
  userId?: string | null;
  firstName: string | null;
  lastName: string | null;
  secondLastName: string | null;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  status: EmployeeStatus;
  isActive: boolean;
  hireDate: string | null;
  terminationDate: string | null;
  branchId: string | null;
  branchName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  jobPositionId: string | null;
  jobPositionName: string | null;
  workScheduleId: string | null;
  workScheduleName: string | null;
  /** URL firmada (15 min) de la foto del gafete; null si no tiene. */
  photoUrl: string | null;
  /** Miniatura 256 px para avatares (mig 160); la original si aún no existe */
  photoThumbUrl?: string | null;
  photoConsentAt: string | null;
  syncSource: SyncSource | null;
  lastSyncedAt: string | null;
}

/** Expediente completo (GET /hr/employees/:id). */
export interface EmployeeDetail extends Employee {
  rfc: string | null;
  curp: string | null;
  imssNumber: string | null;
  birthDate: string | null;
  gender: string | null;
  maritalStatus: string | null;
  address: string | null;
  zipCode: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  salaryType: string | null;
  /** true = el API no mando los montos: solo el super administrador los ve. */
  salaryHidden?: boolean;
  /** Postgres numeric llega como string. */
  dailySalary: number | string | null;
  integratedDailySalary: number | string | null;
  employerRegistration: string | null;
  contractType: string | null;
  /** Departamento y puesto COMO ESTAN EN LA NOMINA (Aspel NOI); informativos. Opcionales: llegan con la mig. 152. */
  noiDepartment?: string | null;
  noiJobPosition?: string | null;
  bloodType?: string | null;
  /** Motivo de baja (catalogo con CHECK: resignation, termination, ...). */
  terminationReason?: string | null;
  workSchedule: WorkScheduleSummary | null;
  supervisor: { id: string; employeeNumber: string; fullName: string | null } | null;
  notes: string | null;
  personalEmail: string | null;
  noiCompany: string | null;
  badgeIssuedAt: string | null;
  badgePrintedCount: number;
  user: { id: string; email: string; isActive: boolean; roleCode: string | null } | null;
  attendanceToday: { lastEventType: string | null; lastEventAt: string | null } | null;
}

export interface EmployeeListResponse {
  data: Employee[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

// --- Entregas de la credencial (app Tonic Life; GET /hr/badges/deliveries) ---

/** `hr` = Sistemas la entrega a RRHH; `employee` = RRHH la entrega al colaborador. */
export type BadgeStage = 'hr' | 'employee';

export interface BadgeDelivery {
  id: string;
  employeeId: string;
  employeeNumber: string | null;
  stage: BadgeStage;
  /** Momento del escaneo (UTC). */
  deliveredAt: string;
  deliveredById: string | null;
  /** Quién la registró: la sesión de la app que escaneó. */
  deliveredByName: string | null;
  /** Quién recibe en RRHH (etapa `hr`); en la etapa `employee` no se captura. */
  receivedByName: string | null;
  source: string;
  isReplacement: boolean;
  notes: string | null;
  voidedAt: string | null;
  voidReason: string | null;
}

export interface BadgeDeliveryListResponse {
  data: BadgeDelivery[];
  pagination: { total: number; page: number; limit: number; pages: number };
}

export interface EmployeeQuery {
  /**
   * Número de empleado, número NOI, código del checador anterior, gafete o
   * nombre (también "nombre apellido").
   */
  search?: string;
  branchId?: string;
  departmentId?: string;
  employmentType?: EmploymentType;
  status?: EmployeeStatus;
  /** true = solo con cuenta de usuario; false = solo expedientes sin acceso. */
  hasSystemAccess?: boolean;
  page?: number;
  limit?: number;
}

/**
 * Alta de expediente. `userId` es OPCIONAL: sin él se crea un expediente SOLO
 * para control de RRHH (sin correo ni rol). El correo de contacto va en
 * `personalEmail`: `employees.email` NUNCA se escribe desde aquí porque un
 * trigger (mig 077) lo propaga al correo de acceso.
 */
export interface CreateEmployeeDto {
  userId?: string;
  /** Si falta y el tipo no es nómina, el API genera un EXT-NNNN. */
  employeeNumber?: string;
  noiNumber?: string;
  noiCompany?: string;
  /** Código con el que checaba en el sistema anterior (mig 213). */
  legacyCheckerCode?: string;
  /** Un nombre + apellido paterno para la credencial; vacío = propuesto. */
  badgeName?: string;
  employmentType?: EmploymentType;
  firstName?: string;
  lastName?: string;
  secondLastName?: string;
  phone?: string;
  personalEmail?: string;
  branchId?: string;
  departmentId?: string;
  jobPositionId?: string;
  workScheduleId?: string;
  hireDate?: string;
  status?: EmployeeStatus;
  rfc?: string;
  curp?: string;
  imssNumber?: string;
  birthDate?: string;
  notes?: string;
}

export interface UpdateEmployeeDto {
  employeeNumber?: string;
  noiNumber?: string | null;
  noiCompany?: string | null;
  /** Código del checador anterior (mig 213); null = quitarlo. Mandarlo SOLO si cambió. */
  legacyCheckerCode?: string | null;
  /** null = volver al propuesto (primer nombre + paterno). */
  badgeName?: string | null;
  employmentType?: EmploymentType;
  firstName?: string;
  lastName?: string;
  secondLastName?: string;
  phone?: string;
  personalEmail?: string | null;
  branchId?: string | null;
  departmentId?: string | null;
  jobPositionId?: string | null;
  workScheduleId?: string | null;
  supervisorId?: string | null;
  hireDate?: string;
  status?: EmployeeStatus;
  terminationDate?: string;
  photoConsentAt?: string | null;
  rfc?: string;
  curp?: string;
  imssNumber?: string;
  birthDate?: string;
  notes?: string;
}

/** Nombre a mostrar: el API arma fullName con COALESCE(workers, employees). */
export function employeeDisplayName(
  e: Pick<Employee, 'fullName' | 'firstName' | 'lastName' | 'secondLastName'>,
): string {
  const armed = [e.firstName, e.lastName, e.secondLastName]
    .filter((p): p is string => !!p && p.trim().length > 0)
    .join(' ')
    .trim();
  return e.fullName?.trim() || armed || 'Sin nombre';
}

/** Iniciales para el avatar local (el módulo ya no usa ui-avatars.com). */
export function employeeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const second = parts.length > 1 ? (parts[1][0] ?? '') : '';
  return (first + second).toUpperCase();
}

// ================================
// IMPORTACIÓN CSV DE EXPEDIENTES
// ================================

/** Columnas del CSV (todas por nombre, el orden es libre). */
export const EMPLOYEE_IMPORT_COLUMNS = [
  'employee_number',
  'noi_number',
  'noi_company',
  'employment_type',
  'first_name',
  'last_name',
  'second_last_name',
  'phone',
  'personal_email',
  'branch_code',
  'department_code',
  'job_position_code',
  'work_schedule_code',
  'hire_date',
  'status',
  'rfc',
  'curp',
  'imss_number',
  'notes',
] as const;

export interface EmployeeImportError {
  row: number;
  message: string;
}

export interface EmployeeImportSampleRow {
  row: number;
  action?: string;
  employeeNumber?: string | null;
  noiNumber?: string | null;
  /** Nombre resuelto por el API (COALESCE workers/employees o el del CSV). */
  fullName?: string | null;
}

export interface EmployeeImportResult {
  dryRun: boolean;
  total: number;
  toCreate: number;
  toUpdate: number;
  unchanged: number;
  errors: EmployeeImportError[];
  sample: EmployeeImportSampleRow[];
}

// ================================
// PANEL DE RRHH
// ================================

export interface HrDashboard {
  employees: {
    total: number;
    active: number;
    nomina: number;
    externos: number;
    withoutSchedule: number;
    withoutPhoto: number;
    withoutBadge: number;
    withoutNoi: number;
  };
  attendanceToday: {
    date: string;
    present: number;
    absent: number;
    openShifts: number;
    late: number;
  };
  vacations: {
    pending: number;
  };
}

// ================================
// CATÁLOGO DE DEPARTAMENTOS
// ================================

export interface Department {
  id: string;
  code: string;
  name: string;
  isActive?: boolean;
  userCount?: number;
  employeeCount?: number;
  headUserId?: string | null;
  headName?: string | null;
  subheadUserId?: string | null;
  subheadName?: string | null;
  /** País al que pertenece el departamento (organigrama agrupa por país). */
  countryId?: string | null;
  countryName?: string | null;
}

export interface CreateDepartmentDto {
  code: string;
  name: string;
  countryId?: string | null;
}

export interface UpdateDepartmentDto {
  code?: string;
  name?: string;
  isActive?: boolean;
  headUserId?: string | null;
  subheadUserId?: string | null;
  countryId?: string | null;
}

// Director General de un país (countries.director_general_user_id).
export interface OrgDirector {
  countryId: string;
  countryCode: string;
  countryName: string;
  directorUserId: string | null;
  directorName: string | null;
}

// ================================
// ORGANIGRAMA (GET /hr/org/chart)
// ================================
//
// Una sola consulta arma TODO el organigrama: países con su Director General,
// departamentos con jefe/subjefe, sucursales con personal y el padrón de
// expedientes activos. El árbol (quién cuelga de quién) se construye en el
// front con estas piezas — ver components/admin/hr/org/org-utils.ts.
//
// La jerarquía real vive en tres lugares distintos de la base y por eso el
// organigrama tiene que tolerar huecos: countries.director_general_user_id
// (usuario), departments.head_user_id / subhead_user_id (usuario) y
// employees.supervisor_id (expediente). Hay departamentos sin país, sin jefe y
// expedientes sin jefe directo ni puesto: la pantalla los agrupa aparte en vez
// de esconderlos.

export interface OrgChartCountry {
  id: string;
  code: string;
  name: string;
  /** users.id del Director General (countries.director_general_user_id). */
  directorUserId: string | null;
  directorName: string | null;
  /** employees.id del director, si además tiene expediente (para la foto). */
  directorEmployeeId: string | null;
  departmentsCount: number;
  employeesCount: number;
}

export interface OrgChartDepartment {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  countryId: string | null;
  countryName: string | null;
  /** Jefe y subjefe son USUARIOS (departments.head_user_id / subhead_user_id). */
  headUserId: string | null;
  headName: string | null;
  headEmployeeId: string | null;
  subheadUserId: string | null;
  subheadName: string | null;
  subheadEmployeeId: string | null;
  employeesCount: number;
}

export interface OrgChartBranch {
  id: string;
  code: string;
  name: string;
  countryId: string | null;
  employeesCount: number;
}

/** Persona del organigrama (expediente, tenga o no cuenta de acceso). */
export interface OrgChartEmployee {
  id: string;
  employeeNumber: string;
  /** COALESCE(workers, employees) ya resuelto por el API. */
  fullName: string;
  initials: string;
  jobPositionId: string | null;
  jobPositionName: string | null;
  jobPositionLevel: number | null;
  /** Departamento EFECTIVO: COALESCE(users.department_id, employees.department_id). */
  departmentId: string | null;
  branchId: string | null;
  branchName: string | null;
  /** employees.supervisor_id (otro EXPEDIENTE, no un usuario). */
  supervisorId: string | null;
  userId: string | null;
  hasSystemAccess: boolean;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  isActive: boolean;
  /** URL firmada (15 min); null si no hay foto o el proveedor es local. */
  photoUrl: string | null;
  /** Miniatura 256 px para avatares (mig 160); la original si aún no existe */
  photoThumbUrl?: string | null;
  isDepartmentHead: boolean;
  isCountryDirector: boolean;
}

/** Huecos por llenar: cada número es una invitación a completar el padrón. */
export interface OrgChartStats {
  employees: number;
  withoutSupervisor: number;
  withoutDepartment: number;
  withoutPosition: number;
  departmentsWithoutHead: number;
  departmentsWithoutCountry: number;
}

export interface OrgChart {
  generatedAt: string;
  countries: OrgChartCountry[];
  departments: OrgChartDepartment[];
  branches: OrgChartBranch[];
  employees: OrgChartEmployee[];
  stats: OrgChartStats;
}

// ================================
// ASISTENCIA (CHECADOR)
// ================================
//
// El empleado teclea su número en el checador del POS Electron, la webcam toma
// la foto y el API guarda el evento. Aquí solo se CONSULTA (RRHH) y se captura
// a mano lo que el checador no alcanzó a registrar.
//
// Ojo: la asistencia es por DÍA CALENDARIO LOCAL de la sucursal; NO usa los
// periodos de negocio 26→25.

/**
 * Los cuatro toques del día, igual que el checador legacy (v1):
 * INGRESO / SALIDA_REFRIGERIO / RETORNO_REFRIGERIO / SALIDA.
 */
export const ATTENDANCE_EVENT_TYPES = [
  'check_in',
  'break_out',
  'break_in',
  'check_out',
] as const;

export type AttendanceEventType = (typeof ATTENDANCE_EVENT_TYPES)[number];

/**
 * Cómo se registró el evento: checador del POS, captura manual de RRHH o
 * migración del checador viejo.
 */
export type AttendanceMethod = 'pos_kiosk' | 'manual' | 'legacy';

export const EVENT_TYPE_LABELS: Record<AttendanceEventType, string> = {
  check_in: 'Entrada',
  break_out: 'Salida a comer',
  break_in: 'Regreso de comer',
  check_out: 'Salida',
};

export const EVENT_TYPE_VARIANTS: Record<AttendanceEventType, BadgeVariant> = {
  check_in: 'success',
  break_out: 'warning',
  break_in: 'info',
  check_out: 'secondary',
};

export const ATTENDANCE_METHOD_LABELS: Record<AttendanceMethod, string> = {
  pos_kiosk: 'Checador POS',
  manual: 'Captura manual',
  legacy: 'Checador anterior',
};

/** Un toque del checador (o una captura manual de RRHH). */
export interface AttendanceEvent {
  id: string;
  employeeId: string;
  /** Número tecleado/resuelto, guardado como snapshot al momento del evento. */
  employeeNumber: string;
  employeeName: string | null;
  /** Sucursal de la TERMINAL donde se checó (la resuelve el servidor). */
  branchId: string;
  branchName: string | null;
  /** Sucursal del expediente del empleado; puede diferir de la anterior. */
  employeeBranchId: string | null;
  employeeBranchName: string | null;
  posLicenseId: string | null;
  posLicenseLabel: string | null;
  eventType: AttendanceEventType;
  /** ISO con zona (TIMESTAMPTZ). */
  occurredAt: string;
  /** 'YYYY-MM-DD' ya materializado con la zona de la sucursal. */
  localDate: string;
  /** 'HH:MM:SS' local de la sucursal. */
  localTime: string;
  timezone: string;
  method: AttendanceMethod;
  /** URL firmada (15 min). null si no hubo foto o no hay GCS configurado. */
  photoUrl: string | null;
  /** Miniatura 256 px para avatares (mig 160); la original si aún no existe */
  photoThumbUrl?: string | null;
  /** Motivo por el que no se pudo subir la foto (el evento se guarda igual). */
  photoError: string | null;
  registeredBy: { id: string; name: string } | null;
  notes: string | null;
  createdAt: string;
}

export interface AttendanceQuery {
  /** 'YYYY-MM-DD'; el API usa el día de hoy (CDMX) si no se mandan. */
  from?: string;
  to?: string;
  branchId?: string;
  employeeId?: string;
  /** Número de empleado, número NOI o nombre. */
  search?: string;
  eventType?: AttendanceEventType;
  page?: number;
  limit?: number;
}

export interface AttendanceListResponse {
  data: AttendanceEvent[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Estado del día de un empleado contra su horario:
 * - on_time / late: checó entrada dentro o fuera de la tolerancia.
 * - absent: tiene horario, el día es laborable y NO hay ningún evento.
 * - no_schedule: checó pero no tiene horario asignado (no se puede evaluar).
 * - incomplete: checó pero el día quedó sin cerrar (falta la salida).
 */
export type AttendanceDayStatus =
  | 'on_time'
  | 'late'
  | 'absent'
  | 'no_schedule'
  | 'incomplete';

export const ATTENDANCE_DAY_STATUS_LABELS: Record<AttendanceDayStatus, string> = {
  on_time: 'A tiempo',
  late: 'Retardo',
  absent: 'Falta',
  no_schedule: 'Sin horario',
  incomplete: 'Incompleto',
};

export const ATTENDANCE_DAY_STATUS_VARIANTS: Record<AttendanceDayStatus, BadgeVariant> = {
  on_time: 'success',
  late: 'warning',
  absent: 'destructive',
  no_schedule: 'secondary',
  incomplete: 'info',
};

/** Un empleado en el resumen de un día: sus cuatro toques, comida y horas. */
export interface AttendanceDaySummaryRow {
  employeeId: string;
  employeeNumber: string;
  employeeName: string | null;
  branchId: string;
  branchName: string | null;
  /** ISO: primer check_in, primer break_out, último break_in, último check_out. */
  checkInAt: string | null;
  breakOutAt: string | null;
  breakInAt: string | null;
  checkOutAt: string | null;
  /** 'HH:MM' local, ya listo para mostrar. */
  checkInTime: string | null;
  breakOutTime: string | null;
  breakInTime: string | null;
  checkOutTime: string | null;
  /** Minutos de comida (break_out → break_in); null si no comió o quedó abierto. */
  breakMinutes: number | null;
  /** Horas de los tramos cerrados; null si ningún tramo cerró. */
  hoursWorked: number | null;
  eventsCount: number;
  /** true si el último evento del día no fue una salida. */
  openShift: boolean;
  firstPhotoUrl: string | null;
  lastPhotoUrl: string | null;
  // --- Horario esperado y desviaciones (null sin horario asignado) ---
  scheduleCode: string | null;
  /** 'HH:MM' del horario asignado. */
  expectedCheckIn: string | null;
  /** null cuando la comida es libre: no hay hora esperada que comparar. */
  expectedBreakOut: string | null;
  expectedBreakIn: string | null;
  expectedCheckOut: string | null;
  /** Cómo se toma la comida en el horario del empleado (null sin horario). */
  scheduleBreakMode: WorkScheduleBreakMode | null;
  /** Minutos de comida permitidos por el horario (null sin horario). */
  scheduleBreakMinutes: number | null;
  /** true si ese día de la semana tenía excepción (los expected* ya la aplican). */
  scheduleDayOverride: boolean;
  /** Zona del horario: con zona, las horas de la fila están en ella (mig 227). */
  scheduleTimezone?: string | null;
  /** Minutos de retardo ya descontada la tolerancia (0 si llegó a tiempo). */
  lateMinutes: number | null;
  /** Minutos de comida por encima de lo permitido + tolerancia. */
  breakExcessMinutes: number | null;
  /** Minutos que se fue antes de la hora de salida. */
  earlyLeaveMinutes: number | null;
  status: AttendanceDayStatus;
}

export interface AttendanceDaySummaryTotals {
  present: number;
  absent: number;
  late: number;
  onTime: number;
  noSchedule: number;
}

export interface AttendanceDaySummary {
  date: string;
  rows: AttendanceDaySummaryRow[];
  summary: AttendanceDaySummaryTotals;
}

export interface AttendanceDayQuery {
  /** 'YYYY-MM-DD'. */
  date?: string;
  branchId?: string;
  search?: string;
}

// --- Calendario del mes de un colaborador (pestaña Asistencia del expediente) ---

/**
 * Estado de un día en el calendario. A los del resumen del día se suman:
 * - in_progress: hoy, ya checó y aún no registra la salida.
 * - pending: hoy, le toca trabajar y todavía no checa.
 * - vacation / holiday / rest: sin checadas por vacaciones aprobadas, día
 *   festivo o descanso de su horario (ninguno es falta).
 * - none: nada que calificar (ver `noneReason`).
 */
export type AttendanceCalendarStatus =
  | AttendanceDayStatus
  | 'in_progress'
  | 'pending'
  | 'vacation'
  | 'leave'
  | 'holiday'
  | 'rest'
  | 'none';

/** El permiso de RRHH que aplica a un día del calendario (mig 232). */
export interface AttendanceCalendarDayLeave {
  id: string;
  /** Folio PER-AAAA-NNNNNN. */
  number: string | null;
  type: string;
  typeLabel: string;
  scope: LeaveScope;
  /** Primer y último día del permiso ('YYYY-MM-DD'); iguales si es de un día. */
  startDate?: string;
  endDate?: string;
  withPay: boolean;
  reason: string | null;
  /** Minutos reales que el permiso dejó sin contar ese día; null = nada que perdonar. */
  waivedLateMinutes: number | null;
  waivedEarlyLeaveMinutes: number | null;
  waivedBreakExcessMinutes: number | null;
}

/**
 * Por qué un día no se califica: aún no llega, está fuera de su relación
 * laboral, es anterior a su primera checada en el sistema (o posterior a la
 * última, si ya no está activo) o no tiene horario asignado.
 */
export type AttendanceCalendarNoneReason =
  | 'future'
  | 'not_employed'
  | 'before_tracking'
  | 'after_tracking'
  | 'no_schedule';

export interface AttendanceCalendarDay {
  /** 'YYYY-MM-DD'. */
  date: string;
  /** 1 = lunes … 7 = domingo. */
  isoWeekday: number;
  status: AttendanceCalendarStatus;
  noneReason: AttendanceCalendarNoneReason | null;
  /** ¿Le tocaba trabajar según su horario? null sin horario activo. */
  workDay: boolean | null;
  holidayName: string | null;
  onVacation: boolean;
  vacationRequestNumber: string | null;
  /** Permiso de RRHH de ese día (de horario o de día completo). */
  leave?: AttendanceCalendarDayLeave | null;
  eventsCount: number;
  /** Sucursal donde cerró el día. */
  branchName: string | null;
  /** 'HH:MM' locales. */
  checkInTime: string | null;
  breakOutTime: string | null;
  breakInTime: string | null;
  checkOutTime: string | null;
  breakMinutes: number | null;
  hoursWorked: number | null;
  openShift: boolean;
  /** Horario DE ESE DÍA (ya con su excepción); null si no aplica. */
  expectedCheckIn: string | null;
  expectedCheckOut: string | null;
  scheduleBreakMinutes: number | null;
  scheduleDayOverride: boolean;
  lateMinutes: number | null;
  breakExcessMinutes: number | null;
  earlyLeaveMinutes: number | null;
}

export interface AttendanceCalendarSummary {
  /** Días con al menos una checada. */
  attended: number;
  onTime: number;
  late: number;
  /** Días ya pasados sin entrada o sin salida. */
  incomplete: number;
  /** Días con checadas que no se pueden calificar por falta de horario. */
  noSchedule: number;
  absent: number;
  /** Días de vacaciones aprobadas en el mes. */
  vacation: number;
  /** Días de permiso de día completo en el mes. */
  leave?: number;
  /** Días que asistió con un permiso de horario. */
  permits?: number;
  /** Minutos de retardo del mes (ya descontada la tolerancia). */
  lateMinutes: number;
}

export interface AttendanceCalendarSchedule {
  code: string;
  name: string | null;
  checkIn: string;
  checkOut: string;
  workDays: number[];
  lateToleranceMinutes: number;
  /** false = horario desactivado: no genera faltas ni descansos. */
  active: boolean;
  /** Zona horaria del horario; null = la de la sucursal donde checa. */
  timezone?: string | null;
}

export interface AttendanceMonthCalendar {
  employeeId: string;
  schedule: AttendanceCalendarSchedule | null;
  /** 'YYYY-MM'. */
  month: string;
  from: string;
  to: string;
  /** Hoy según el servidor: en la zona del horario si la tiene; si no, hora Centro. */
  today: string;
  /** Zona en que están las horas de los días; null = la de la sucursal donde checó. */
  timezone?: string | null;
  /** Desde qué día se le cuentan faltas (su primera checada); null = nunca ha checado. */
  trackedSince: string | null;
  days: AttendanceCalendarDay[];
  summary: AttendanceCalendarSummary;
}

// --- Calendario GENERAL del mes (pestaña «Calendario» de RRHH › Asistencia) ---

export interface AttendanceOverviewQuery {
  /** 'YYYY-MM'. */
  month: string;
  branchId?: string;
  /** Número de empleado, número NOI, nombre o departamento. */
  search?: string;
}

/** Cuántas personas quedaron en cada estado ese día. */
export interface AttendanceOverviewDayCounts {
  /** Con al menos una checada. */
  attended: number;
  onTime: number;
  late: number;
  incomplete: number;
  /** Hoy: ya checaron y aún no salen. */
  inProgress: number;
  /** Checaron, pero no tienen horario contra el cual calificar. */
  noSchedule: number;
  absent: number;
  /** Hoy: les toca trabajar y aún no checan. */
  pending: number;
  vacation: number;
  /** Con permiso de día completo. */
  leave?: number;
}

export interface AttendanceOverviewDay {
  /** 'YYYY-MM-DD'. */
  date: string;
  /** 1 = lunes … 7 = domingo. */
  isoWeekday: number;
  holidayName: string | null;
  counts: AttendanceOverviewDayCounts;
}

/** Un día de una persona, en corto: solo viaja lo que el día sí tiene. */
export interface AttendanceOverviewCell {
  status: AttendanceCalendarStatus;
  noneReason?: AttendanceCalendarNoneReason;
  /** 'HH:MM' locales. */
  checkInTime?: string;
  checkOutTime?: string;
  lateMinutes?: number;
  /** true = asistió con un permiso de horario de RRHH. */
  permit?: boolean;
}

export interface AttendanceOverviewEmployee {
  employeeId: string;
  employeeNumber: string;
  noiNumber: string | null;
  employeeName: string | null;
  branchName: string | null;
  departmentName: string | null;
  scheduleCode: string | null;
  /** Tiene horario y está activo: se le cuentan faltas y descansos. */
  scheduleActive: boolean;
  timezone: string | null;
  /** Desde qué día se le cuentan faltas; null = nunca ha checado. */
  trackedSince: string | null;
  summary: AttendanceCalendarSummary;
  /** Un elemento por día del mes, en orden (índice 0 = día 1). */
  days: AttendanceOverviewCell[];
}

/** Totales del mes en días-persona. */
export interface AttendanceOverviewSummary {
  employees: number;
  attended: number;
  onTime: number;
  late: number;
  incomplete: number;
  absent: number;
  vacation: number;
  /** Días de permiso de día completo. */
  leave?: number;
  /** Días con asistencia y permiso de horario. */
  permits?: number;
  lateMinutes: number;
}

export interface AttendanceMonthOverview {
  branchId: string | null;
  /** 'YYYY-MM'. */
  month: string;
  from: string;
  to: string;
  /** Hoy según el servidor (hora Centro). */
  today: string;
  days: AttendanceOverviewDay[];
  employees: AttendanceOverviewEmployee[];
  summary: AttendanceOverviewSummary;
  /** Activos que no aparecen: sin horario asignado y sin checadas en el mes. */
  withoutSchedule: number;
}

/** Captura manual de RRHH (requiere permiso hr:manage). */
export interface ManualAttendanceInput {
  employeeId: string;
  eventType: AttendanceEventType;
  /** ISO; el API materializa la fecha/hora local con la zona de branchId. */
  occurredAt: string;
  branchId: string;
  notes?: string;
}

/**
 * Corrección de una checada ya registrada (PATCH /hr/attendance/:id, permiso
 * hr:manage). El API rechaza cualquier campo extra: se manda SOLO lo que
 * cambió más el motivo (ver lib/attendance/correction.ts).
 */
export interface CorrectAttendanceInput {
  /** Solo si cambió el tipo. */
  eventType?: AttendanceEventType;
  /** ISO 8601 con zona; solo si cambió la fecha/hora. */
  occurredAt?: string;
  /** Motivo de la corrección, de 5 a 500 caracteres. */
  reason: string;
}

// ================================
// VACACIONES
// ================================
//
// El API responde la fila cruda de vacation_requests (snake_case); el service
// la normaliza a este tipo.

export interface Vacation {
  id: string;
  requestNumber: string | null;
  employeeId: string;
  employeeNumber: string | null;
  employeeName: string | null;
  startDate: string;
  endDate: string;
  totalCalendarDays: number | null;
  /** Días hábiles solicitados (es el dato que descuenta el saldo). */
  totalBusinessDays: number | null;
  status: VacationStatus;
  requestComments: string | null;
  requestedAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  rejectedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
}

export interface VacationListResponse {
  data: Vacation[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

export interface VacationQuery {
  employeeId?: string;
  status?: VacationStatus;
  /** 'YYYY-MM-DD' (se mandan como fromDate/toDate). */
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface CreateVacationDto {
  startDate: string;
  endDate: string;
  /** El API lo llama `comments` (no `reason`). */
  comments?: string;
}

export interface ReviewVacationDto {
  notes?: string;
}

// ================================
// VIÁTICOS (pantalla sin backend — ver AdminSidebar)
// ================================

export interface ExpenseItem {
  id: string;
  expenseId: string;
  category: ExpenseCategory;
  description: string;
  expenseDate: string;
  amount: number;
  hasReceipt: boolean;
  receiptUrl?: string;
  receiptNumber?: string;
  vendorRfc?: string;
  vendorName?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  employeeId: string;
  expenseNumber: string;
  title: string;
  description?: string;
  tripStartDate?: string;
  tripEndDate?: string;
  destination?: string;
  totalAmount: number;
  currency: string;
  status: ExpenseStatus;
  sentAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  approvalNotes?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  verificationNotes?: string;
  refundedBy?: string;
  refundedAt?: string;
  refundReference?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
  // Relations
  employee?: {
    id: string;
    employeeNumber?: string;
    department?: string;
    firstName?: string;
    lastName?: string;
    user?: { firstName: string; lastName: string };
  };
  items?: ExpenseItem[];
  approver?: {
    id: string;
    firstName: string;
    lastName: string;
  };
  verifier?: {
    id: string;
    firstName: string;
    lastName: string;
  };
}

export interface ExpenseListResponse {
  data: Expense[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ExpenseQuery {
  employeeId?: string;
  status?: ExpenseStatus;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface CreateExpenseDto {
  title: string;
  description?: string;
  tripStartDate?: string;
  tripEndDate?: string;
  destination?: string;
  currency?: string;
}

export interface UpdateExpenseDto {
  title?: string;
  description?: string;
  tripStartDate?: string;
  tripEndDate?: string;
  destination?: string;
}

export interface ExpenseItemDto {
  category: ExpenseCategory;
  description: string;
  expenseDate: string;
  amount: number;
  hasReceipt?: boolean;
  receiptUrl?: string;
  receiptNumber?: string;
  vendorRfc?: string;
  vendorName?: string;
  notes?: string;
}

export interface ReviewExpenseDto {
  notes?: string;
  rejectionReason?: string;
}

// ================================
// PERMISOS DE RRHH (mig 232)
// ================================

/** hours = ajuste del horario de un día (la persona asiste); day = día(s) completos. */
export type LeaveScope = 'day' | 'hours';
export type LeaveStatus = 'approved' | 'cancelled';

/** Un tipo del catálogo (GET /hr/leaves/types). */
export interface LeaveType {
  code: string;
  scope: LeaveScope;
  label: string;
  description: string;
  /** Con goce de sueldo por omisión. */
  withPay: boolean;
  waiveLate: boolean;
  waiveEarlyLeave: boolean;
  waiveBreak: boolean;
  /** true = quien captura elige qué se deja de contar. */
  customEffects: boolean;
}

export interface EmployeeLeave {
  id: string;
  /** Folio PER-AAAA-NNNNNN. */
  number: string;
  employeeId: string;
  employeeNumber: string;
  noiNumber: string | null;
  employeeName: string | null;
  departmentName: string | null;
  type: string;
  typeLabel: string;
  scope: LeaveScope;
  /** 'YYYY-MM-DD'. */
  startDate: string;
  endDate: string;
  /** Días naturales. */
  days: number;
  withPay: boolean;
  waiveLate: boolean;
  waiveEarlyLeave: boolean;
  waiveBreak: boolean;
  reason: string;
  authorizedByName: string | null;
  status: LeaveStatus;
  createdAt: string;
  createdByName: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancellationReason: string | null;
}

export interface LeaveListResponse {
  /** false = falta aplicar la migración 232 en el servidor. */
  ready: boolean;
  data: EmployeeLeave[];
  pagination: { total: number; page: number; limit: number; pages: number };
}

export interface LeaveQuery {
  employeeId?: string;
  from?: string;
  to?: string;
  status?: LeaveStatus;
  scope?: LeaveScope;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateLeaveInput {
  employeeId: string;
  type: string;
  startDate: string;
  endDate?: string;
  withPay?: boolean;
  waiveLate?: boolean;
  waiveEarlyLeave?: boolean;
  waiveBreak?: boolean;
  reason: string;
  authorizedByName?: string;
}

// ================================
// VACACIONES POR PERIODO (mig 233)
// ================================
//
// RRHH lleva las vacaciones como en la «Solicitud y constancia de vacaciones»
// de papel: por periodo de aniversario («2027-2028» nace en el aniversario de
// 2027), con un saldo que RRHH confirma. Estos tipos son el contrato de las
// rutas nuevas (/hr/employees/:id/vacation-*, /hr/vacation-*, /hr/holidays);
// las rutas anteriores (/hr/vacations) siguen respondiendo la fila cruda.

/** Un renglón de la tabla de antigüedad: de `yearsFrom` a `yearsTo` años tocan `days`. */
export interface VacationRule {
  yearsFrom: number;
  yearsTo: number;
  days: number;
}

/** past = ya terminó · current = el vigente · next = aún no nace (adelantadas). */
export type VacationPeriodStatus = 'past' | 'current' | 'next';

export interface VacationPeriod {
  /** Año del aniversario en que nace: 2027 = «2027-2028». */
  periodYear: number;
  label: string;
  /** 'YYYY-MM-DD': el aniversario y la víspera del siguiente. */
  startDate: string;
  endDate: string;
  /** Años de servicio que cumple el día que nace el periodo. */
  yearsOfService: number;
  status: VacationPeriodStatus;
  /** Lo que da la tabla de antigüedad. */
  ruleDays: number;
  /** false = RRHH aún no confirma el saldo: los números son la propuesta. */
  stored: boolean;
  balanceId: string | null;
  entitledDays: number;
  additionalDays: number;
  /** Días disfrutados antes de llevar el periodo en el sistema. */
  openingUsedDays: number;
  /** Días de las solicitudes aprobadas. */
  requestDays: number;
  /** Días de las solicitudes pendientes de firma (aún no descuentan). */
  pendingRequestDays: number;
  usedDays: number;
  availableDays: number;
  notes: string | null;
}

/** Una solicitud de vacaciones como la responden las rutas nuevas. */
export interface VacationRequest {
  id: string;
  /** Folio VAC-AAAA-NNNNNN. */
  number: string | null;
  employeeId: string;
  employeeNumber: string | null;
  noiNumber: string | null;
  employeeName: string | null;
  departmentName: string | null;
  balanceId: string | null;
  periodYear: number | null;
  periodLabel: string | null;
  startDate: string;
  endDate: string;
  /** Días que se descuentan del saldo. */
  days: number;
  calendarDays: number;
  /** Día en que regresa a laborar. */
  returnDate: string | null;
  status: VacationStatus;
  comments: string | null;
  authorizedByName: string | null;
  createdAt: string;
  requestedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  rejectedAt: string | null;
  rejectedByName: string | null;
  rejectionReason: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancellationReason: string | null;
}

export interface VacationEmployeeHeader {
  id: string;
  employeeNumber: string | null;
  noiNumber: string | null;
  name: string | null;
  departmentName: string | null;
  hireDate: string | null;
  terminationDate: string | null;
  status: string | null;
  /** Años cumplidos hoy; null sin fecha de ingreso. */
  yearsOfService: number | null;
  /** Días que trabaja según su horario (1 = lunes); null = sin horario activo. */
  workDays: number[] | null;
}

export interface VacationSummary {
  /** false = falta aplicar la migración 233 en el servidor. */
  ready: boolean;
  today: string;
  employee: VacationEmployeeHeader;
  /** Del más reciente al más antiguo; siempre trae el vigente y el siguiente. */
  periods: VacationPeriod[];
  suggestedPeriodYear: number | null;
  requests: VacationRequest[];
}

export interface VacationQuote {
  startDate: string;
  endDate: string;
  /** Días que se descuentan (laborables de su horario, sin festivos). */
  days: number;
  calendarDays: number;
  dates: string[];
  skipped: { date: string; reason: 'rest' | 'holiday'; name: string | null }[];
  returnDate: string;
  /** default = sin horario activo: se contó de lunes a sábado. */
  basis: 'schedule' | 'default';
  /** true = falta cargar los festivos de algún año de esas fechas. */
  holidaysMissing: boolean;
  /** Esos años (solo se descontaron los festivos que se repiten cada año). */
  holidaysMissingYears?: number[];
  conflict: { code: string; message: string } | null;
}

export interface SaveVacationBalanceInput {
  entitledDays: number;
  additionalDays?: number;
  openingUsedDays?: number;
  notes?: string;
}

export interface RegisterVacationInput {
  startDate: string;
  endDate: string;
  periodYear?: number;
  /** Solo si RRHH ajusta lo que contó el sistema. */
  days?: number;
  returnDate?: string;
  comments?: string;
  authorizedByName?: string;
  /** true (default) = queda autorizada; false = pendiente de firma. */
  approved?: boolean;
  /** Solo si el periodo aún no tiene saldo confirmado. */
  balance?: Partial<SaveVacationBalanceInput>;
}

/** Todo lo que lleva la «Solicitud y constancia de vacaciones». */
export interface VacationPrintData {
  employer: string;
  request: VacationRequest;
  employee: {
    id: string;
    /** «APELLIDOS NOMBRES», como en el formato. */
    formName: string | null;
    name: string | null;
    number: string | null;
    hireDate: string | null;
    departmentName: string | null;
    jobPositionName: string | null;
    branchName: string | null;
    supervisorName: string | null;
  };
  period: {
    label: string;
    entitledDays: number;
    additionalDays: number;
    /** Saldo que queda después de ESTA solicitud. */
    remainingDays: number;
  } | null;
}

export type VacationBalanceFilter = 'all' | 'pending' | 'confirmed' | 'no_hire_date';

export interface VacationBalancesQuery {
  search?: string;
  filter?: VacationBalanceFilter;
  page?: number;
  limit?: number;
}

/** Una persona en la tabla de saldos de la plantilla. */
export interface VacationBalanceRow extends VacationEmployeeHeader {
  /** El periodo vigente; null en su primer año o sin fecha de ingreso. */
  current: VacationPeriod | null;
  next: VacationPeriod | null;
  storedPeriods: number;
  /** Días por disfrutar sumando los periodos con saldo confirmado. */
  availableDays: number;
}

export interface VacationBalancesResponse {
  ready: boolean;
  today: string;
  totals: {
    employees: number;
    withoutHireDate: number;
    /** Ya cumplieron un año y falta confirmar su saldo vigente. */
    pendingBalance: number;
    confirmed: number;
    firstYear: number;
  };
  data: VacationBalanceRow[];
  pagination: { total: number; page: number; limit: number; pages: number };
}

export type HolidayType = 'official' | 'company' | 'bridge';

export const HOLIDAY_TYPE_LABELS: Record<HolidayType, string> = {
  official: 'De ley',
  company: 'De la empresa',
  bridge: 'Puente',
};

export interface Holiday {
  id: string;
  /** 'YYYY-MM-DD'. */
  date: string;
  name: string;
  type: HolidayType | string;
  /** Se repite cada año (no se cambia desde RRHH). */
  recurring: boolean;
  active: boolean;
  /** false en los pasados y en los que se repiten cada año. */
  editable: boolean;
}

export interface HolidaysResponse {
  year: number;
  today: string;
  /** Último año con festivos cargados; después de él no se descuenta ninguno. */
  lastYearLoaded: number | null;
  firstYearLoaded: number | null;
  data: Holiday[];
}

export interface CreateHolidayInput {
  date: string;
  name: string;
  type?: HolidayType;
}

export interface UpdateHolidayInput {
  date?: string;
  name?: string;
  type?: HolidayType;
  active?: boolean;
}
