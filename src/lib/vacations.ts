// vacations.ts - Reglas puras de las pantallas de vacaciones (sin React).
//
// El API es quien decide (saldos, días que se descuentan, traslapes); aquí vive
// solo lo que la pantalla necesita ANTES de mandar: validar lo capturado, decir
// en claro qué va a pasar y escribir las fechas como las lleva el formato de
// papel «Solicitud y constancia de vacaciones».

import type {
  Holiday,
  VacationPeriod,
  VacationPeriodStatus,
  VacationPrintData,
  VacationQuote,
  VacationRule,
} from '@/types/hr';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const WEEKDAYS = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
] as const;

/** Tope de días por saldo que acepta el API. */
export const MAX_BALANCE_DAYS = 120;
export const MAX_RULE_YEARS = 80;
export const MAX_RULE_DAYS = 60;

interface DateParts {
  year: number;
  month: number;
  day: number;
}

/** Parte un 'YYYY-MM-DD' (o un ISO con hora); null si no es una fecha. */
function parts(value: string | null | undefined): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 0 = domingo … 6 = sábado, sin depender de la zona horaria del navegador. */
function weekdayOf(p: DateParts): number {
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

const stripAccents = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '');

// ---------------------------------------------------------------------------
// Textos de días
// ---------------------------------------------------------------------------

/** «5 días», «1 día», «2.5 días». */
export function daysLabel(days: number): string {
  const n = Math.round(days * 10) / 10;
  return `${n.toLocaleString('es-MX', { maximumFractionDigits: 1 })} ${n === 1 ? 'día' : 'días'}`;
}

/** Como en el formato: «05 DIAS», «17 DIAS», «01 DIA», «2.5 DIAS». */
export function formDays(days: number): string {
  const n = Math.round(days * 10) / 10;
  const text = Number.isInteger(n) ? pad2(n) : String(n);
  return `${text} ${n === 1 ? 'DIA' : 'DIAS'}`;
}

/** «7 años cumplidos», «1 año cumplido», «Menos de un año». */
export function seniorityLabel(years: number | null | undefined): string {
  if (years === null || years === undefined) return 'Sin fecha de ingreso';
  if (years < 1) return 'Menos de un año';
  return years === 1 ? '1 año cumplido' : `${years} años cumplidos`;
}

const WORK_DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/**
 * Los días que trabaja, como se dicen: «lunes a sábado», «lunes, miércoles y
 * viernes». Sin horario activo el sistema cuenta de lunes a sábado.
 */
export function workDaysLabel(workDays: readonly number[] | null | undefined): string {
  const days = [...new Set(workDays ?? [])].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (days.length === 0) return 'sin horario asignado (se cuenta de lunes a sábado)';
  const names = days.map((d) => WORK_DAY_NAMES[d - 1]);
  if (names.length === 1) return names[0];
  const consecutive = days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  if (consecutive && names.length > 2) return `${names[0]} a ${names[names.length - 1]}`;
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

export const PERIOD_STATUS_LABELS: Record<VacationPeriodStatus, string> = {
  current: 'Vigente',
  next: 'Siguiente (adelantadas)',
  past: 'Anterior',
};

// ---------------------------------------------------------------------------
// Fechas como las lleva el formato de papel
// ---------------------------------------------------------------------------

/** «14-ene-19» (fecha de ingreso y de solicitud). */
export function formShortDate(value: string | null | undefined): string {
  const p = parts(value);
  if (!p) return '';
  return `${pad2(p.day)}-${MONTHS[p.month - 1].slice(0, 3)}-${pad2(p.year % 100)}`;
}

/** «14/12/2026» (a partir de / hasta). */
export function formSlashDate(value: string | null | undefined): string {
  const p = parts(value);
  if (!p) return '';
  return `${pad2(p.day)}/${pad2(p.month)}/${p.year}`;
}

/** «sábado 19 de diciembre de 2026». */
export function longDate(value: string | null | undefined): string {
  const p = parts(value);
  if (!p) return '';
  return `${WEEKDAYS[weekdayOf(p)]} ${p.day} de ${MONTHS[p.month - 1]} de ${p.year}`;
}

/** «REGRESANDO A LABORAR EL DIA SABADO 19 DE DICIEMBRE DE 2026.» */
export function formReturnNote(returnDate: string | null | undefined): string {
  const text = longDate(returnDate);
  if (!text) return '';
  return `REGRESANDO A LABORAR EL DIA ${stripAccents(text).toUpperCase()}.`;
}

/** Mayúsculas sin acentos (la Ñ se conserva), como se llena el formato. */
export function formUpper(text: string | null | undefined): string {
  return (text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
    .replace(/[ÁÀÄÂ]/g, 'A')
    .replace(/[ÉÈËÊ]/g, 'E')
    .replace(/[ÍÌÏÎ]/g, 'I')
    .replace(/[ÓÒÖÔ]/g, 'O')
    .replace(/[ÚÙÜÛ]/g, 'U');
}

/** El día (fecha de negocio, hora Centro) de un instante ISO. */
export function businessDateOf(isoInstant: string | null | undefined): string {
  if (!isoInstant) return '';
  const date = new Date(isoInstant);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}

// ---------------------------------------------------------------------------
// Lo que lleva la «Solicitud y constancia de vacaciones»
// ---------------------------------------------------------------------------

export type VacationFormEmployeeType = 'sindicalizado' | 'confianza';

export interface VacationFormData {
  /** «APELLIDOS NOMBRES». */
  employeeName: string;
  /** null = las dos casillas en blanco, para marcarla a mano. */
  employeeType: VacationFormEmployeeType | null;
  employeeNumber: string;
  /** 'YYYY-MM-DD'. */
  hireDate: string | null;
  requestDate: string | null;
  /** «DIRECCION» del formato (por ejemplo CORPORATIVO). */
  division: string;
  department: string;
  jobPosition: string;
  residence: string;
  startDate: string;
  endDate: string;
  days: number;
  /** «2027-2028». */
  periodLabel: string;
  /** Saldo que queda después de estas vacaciones; null = casilla en blanco. */
  remainingDays: number | null;
  returnDate: string | null;
  /** Razón social del contrato. */
  employer: string;
  folio: string | null;
  observations?: string | null;
  /** 2 = una segunda copia en la mitad de abajo de la hoja. */
  copies?: 1 | 2;
}

/**
 * Lo que el expediente NO tiene y se captura al imprimir: la dirección a la que
 * pertenece, dónde vive y si es sindicalizado o de confianza.
 */
export interface VacationFormExtras {
  division: string;
  residence: string;
  employeeType: VacationFormEmployeeType | null;
  /** '' = el día en que se registró la solicitud. */
  requestDate: string;
  copies: 1 | 2;
}

/** Junta los datos del servidor con lo capturado al imprimir. */
export function vacationFormData(
  print: VacationPrintData,
  extras: VacationFormExtras,
): VacationFormData {
  const { request, employee, period } = print;
  return {
    employeeName: formUpper(employee.formName ?? employee.name),
    employeeType: extras.employeeType,
    employeeNumber: employee.number ?? '',
    hireDate: employee.hireDate,
    requestDate: extras.requestDate || businessDateOf(request.createdAt) || null,
    division: extras.division.trim(),
    department: employee.departmentName ?? '',
    jobPosition: employee.jobPositionName ?? '',
    residence: extras.residence.trim(),
    startDate: request.startDate,
    endDate: request.endDate,
    days: request.days,
    periodLabel: period?.label ?? request.periodLabel ?? '',
    remainingDays: period ? period.remainingDays : null,
    returnDate: request.returnDate,
    employer: print.employer,
    folio: request.number,
    observations: request.comments,
    copies: extras.copies,
  };
}

// ---------------------------------------------------------------------------
// Números capturados
// ---------------------------------------------------------------------------

/**
 * Lee un número de días capturado («12», «2.5», «2,5»). null si está vacío o no
 * es un número; se aceptan medios días (un decimal).
 */
export function parseDays(text: string): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d)?$/.test(clean)) return null;
  return Number(clean);
}

// ---------------------------------------------------------------------------
// Saldo de un periodo
// ---------------------------------------------------------------------------

// Pedido de Sistemas (21-dic-2026): RRHH captura lo que trae su control, el TOTAL
// de días del periodo y cuántos LE QUEDAN por disfrutar. Antes se pedían los «ya
// disfrutados» de antes del sistema y era fácil contar dos veces las vacaciones
// que ya estaban registradas aquí. Lo tomado antes del sistema ahora se calcula:
// total − registrados en el sistema − lo que le queda.

export interface BalanceFormState {
  /** Total de días que le da el periodo (sin los adicionales). */
  entitledDays: string;
  additionalDays: string;
  /** Lo que le queda por disfrutar, ya descontado lo registrado en el sistema. */
  remainingDays: string;
  notes: string;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Abre con el saldo guardado o, si aún no lo hay, con la propuesta de la tabla. */
export function initialBalanceForm(period: VacationPeriod): BalanceFormState {
  return {
    entitledDays: String(period.stored ? period.entitledDays : period.ruleDays),
    additionalDays: period.stored && period.additionalDays ? String(period.additionalDays) : '',
    remainingDays: String(period.stored ? Math.max(0, period.availableDays) : period.ruleDays),
    notes: period.notes ?? '',
  };
}

export interface BalanceFormResult {
  error: string | null;
  /** true = falta un número o no se entiende (el aviso espera a que intente guardar). */
  incomplete: boolean;
  entitledDays: number;
  additionalDays: number;
  /** Total del periodo: lo que le corresponde más los adicionales. */
  totalDays: number;
  /** Días ya autorizados en el sistema contra ese periodo. */
  requestDays: number;
  /** Lo que se guarda como tomado ANTES de llevarlo en el sistema; se calcula. */
  openingUsedDays: number;
  /** Lo que le queda por disfrutar (lo capturado). */
  availableDays: number;
}

/**
 * Valida el saldo capturado y calcula lo tomado antes del sistema. `requestDays`
 * son los días ya autorizados en el sistema contra ese periodo: con ellos
 * descontados no le pueden quedar más días que el total.
 */
export function balanceFormResult(form: BalanceFormState, requestDays = 0): BalanceFormResult {
  const entitled = parseDays(form.entitledDays);
  const additional = form.additionalDays.trim() ? parseDays(form.additionalDays) : 0;
  const remaining = parseDays(form.remainingDays);
  const total = round1((entitled ?? 0) + (additional ?? 0));
  const base = {
    incomplete: false,
    entitledDays: entitled ?? 0,
    additionalDays: additional ?? 0,
    totalDays: total,
    requestDays,
    openingUsedDays: 0,
    availableDays: remaining ?? 0,
  };
  const missing = (error: string): BalanceFormResult => ({ ...base, incomplete: true, error });
  if (entitled === null) {
    return missing('Escribe el total de días del periodo (por ejemplo 12 o 12.5).');
  }
  if (additional === null) {
    return missing('Los días adicionales deben ser un número (por ejemplo 2).');
  }
  if (remaining === null) {
    return missing('Escribe cuántos días le quedan por disfrutar (0 si ya los tomó todos).');
  }
  if ([entitled, additional, remaining].some((n) => n > MAX_BALANCE_DAYS)) {
    return { ...base, error: `Ningún número puede pasar de ${MAX_BALANCE_DAYS} días.` };
  }
  if ([entitled, additional, remaining].some((n) => !Number.isInteger(n * 2))) {
    return { ...base, error: 'Los días van en enteros o medios días (por ejemplo 7 o 7.5).' };
  }
  const opening = round1(total - requestDays - remaining);
  if (opening < 0) {
    const most = round1(total - requestDays);
    return {
      ...base,
      error:
        requestDays <= 0
          ? `No le pueden quedar más días (${daysLabel(remaining)}) que el total del periodo (${daysLabel(total)}).`
          : most < 0
            ? `El total del periodo (${daysLabel(total)}) no puede ser menor que los ${daysLabel(requestDays)} que ya tiene registrados en el sistema.`
            : `No le pueden quedar ${daysLabel(remaining)}: de los ${daysLabel(total)} del periodo ya tiene ${daysLabel(requestDays)} registrados en el sistema, así que le quedan ${daysLabel(most)} como máximo.`,
    };
  }
  return { ...base, openingUsedDays: opening, error: null };
}

// ---------------------------------------------------------------------------
// Registrar vacaciones
// ---------------------------------------------------------------------------

/** Los periodos a los que se puede cargar una solicitud nueva, del más antiguo al más nuevo. */
export function chargeablePeriods(periods: readonly VacationPeriod[]): VacationPeriod[] {
  return periods
    .filter((p) => p.status !== 'past' || (p.stored && p.availableDays > 0))
    .slice()
    .sort((a, b) => a.periodYear - b.periodYear);
}

/** «2026-2027 · vigente · quedan 9 días» / «… · saldo por confirmar». */
export function periodOptionLabel(period: VacationPeriod): string {
  const status =
    period.status === 'current'
      ? 'vigente'
      : period.status === 'next'
        ? 'siguiente, adelantadas'
        : 'anterior';
  const balance = period.stored
    ? `quedan ${daysLabel(period.availableDays)}`
    : 'saldo por confirmar';
  return `${period.label} · ${status} · ${balance}`;
}

/** «No cuenta: domingo 20 (descanso), viernes 25 (Navidad)». '' si todo cuenta. */
export function skippedLabel(quote: Pick<VacationQuote, 'skipped'>): string {
  if (quote.skipped.length === 0) return '';
  const items = quote.skipped.slice(0, 6).map((s) => {
    const p = parts(s.date);
    const day = p ? `${WEEKDAYS[weekdayOf(p)]} ${p.day}` : s.date;
    return `${day} (${s.reason === 'holiday' ? (s.name ?? 'festivo') : 'descanso'})`;
  });
  const more = quote.skipped.length - items.length;
  return `No ${quote.skipped.length === 1 ? 'cuenta' : 'cuentan'}: ${items.join(', ')}${more > 0 ? ` y ${more} más` : ''}.`;
}

export interface VacationFormState {
  startDate: string;
  endDate: string;
  /** '' = sin elegir. */
  periodYear: string;
  /** '' = los que contó el sistema. */
  days: string;
  /** '' = el siguiente día laborable. */
  returnDate: string;
  approved: boolean;
  authorizedByName: string;
  comments: string;
}

/**
 * Qué impide guardar (null = se puede). `days` son los que se van a descontar
 * (los ajustados o los del sistema) y `available` el saldo del periodo elegido.
 */
export function vacationFormError(input: {
  form: VacationFormState;
  quote: VacationQuote | null;
  period: VacationPeriod | null;
  /** Saldo del periodo con lo capturado (si el periodo aún no tenía saldo). */
  available: number | null;
  balanceError: string | null;
}): string | null {
  const { form, quote, period } = input;
  if (!form.startDate || !form.endDate) return 'Elige el primer y el último día de vacaciones.';
  if (form.endDate < form.startDate) return 'El último día no puede ser antes del primero.';
  if (!quote) return 'Espera a que se cuenten los días.';
  if (quote.conflict) return quote.conflict.message;
  const override = form.days.trim();
  let days = quote.days;
  if (override) {
    const parsed = /^\d{1,3}$/.test(override) ? Number(override) : null;
    if (parsed === null || parsed < 1) return 'Los días a descontar deben ser un número entero.';
    if (parsed > quote.calendarDays) {
      return `No se pueden descontar más días (${parsed}) que los que hay en esas fechas (${quote.calendarDays}).`;
    }
    days = parsed;
  }
  if (days < 1) {
    return 'En esas fechas no hay ningún día laborable: son descansos o festivos.';
  }
  if (form.returnDate && form.returnDate <= form.endDate) {
    return 'El regreso debe ser después del último día de vacaciones.';
  }
  if (!period) return 'Elige a qué periodo se cargan.';
  if (input.balanceError) return input.balanceError;
  if (form.approved && input.available !== null && days > input.available) {
    return `No alcanza el saldo del periodo ${period.label}: quedan ${daysLabel(input.available)} y se piden ${daysLabel(days)}.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Tabla de antigüedad
// ---------------------------------------------------------------------------

/** «1 año», «6 a 10 años». */
export function ruleRangeLabel(rule: Pick<VacationRule, 'yearsFrom' | 'yearsTo'>): string {
  if (rule.yearsFrom === rule.yearsTo) {
    return rule.yearsFrom === 1 ? '1 año' : `${rule.yearsFrom} años`;
  }
  return `${rule.yearsFrom} a ${rule.yearsTo} años`;
}

/** Los días que tocan a esos años de servicio (0 si la tabla no los cubre). */
export function ruleDaysFor(years: number, rules: readonly VacationRule[]): number {
  return rules.find((r) => years >= r.yearsFrom && years <= r.yearsTo)?.days ?? 0;
}

export interface RuleRowState {
  yearsTo: string;
  days: string;
}

/** La tabla como se edita: cada renglón empieza donde terminó el anterior. */
export function rulesToRows(rules: readonly VacationRule[]): RuleRowState[] {
  return rules
    .slice()
    .sort((a, b) => a.yearsFrom - b.yearsFrom)
    .map((r) => ({ yearsTo: String(r.yearsTo), days: String(r.days) }));
}

export interface RulesFormResult {
  error: string | null;
  rules: VacationRule[];
}

/**
 * Arma la tabla desde los renglones capturados. El «desde» de cada renglón es
 * el «hasta» del anterior más uno: así no puede haber huecos ni encimados.
 */
export function rulesFromRows(rows: readonly RuleRowState[]): RulesFormResult {
  const rules: VacationRule[] = [];
  if (rows.length === 0) return { error: 'La tabla necesita al menos un renglón.', rules };
  let from = 1;
  for (let i = 0; i < rows.length; i += 1) {
    const n = i + 1;
    const yearsTo = /^\d{1,2}$/.test(rows[i].yearsTo.trim()) ? Number(rows[i].yearsTo) : NaN;
    const days = /^\d{1,2}$/.test(rows[i].days.trim()) ? Number(rows[i].days) : NaN;
    if (!Number.isInteger(yearsTo) || yearsTo < from || yearsTo > MAX_RULE_YEARS) {
      return {
        error: `Renglón ${n}: «hasta» debe ser un año entre ${from} y ${MAX_RULE_YEARS}.`,
        rules,
      };
    }
    if (!Number.isInteger(days) || days < 1 || days > MAX_RULE_DAYS) {
      return { error: `Renglón ${n}: los días deben ir de 1 a ${MAX_RULE_DAYS}.`, rules };
    }
    const previous = rules[rules.length - 1];
    if (previous && days < previous.days) {
      return {
        error: `Renglón ${n}: a más antigüedad no pueden tocar menos días (${days} contra ${previous.days}).`,
        rules,
      };
    }
    rules.push({ yearsFrom: from, yearsTo, days });
    from = yearsTo + 1;
  }
  return { error: null, rules };
}

export const sameRules = (a: readonly VacationRule[], b: readonly VacationRule[]): boolean =>
  a.length === b.length &&
  a.every(
    (rule, i) =>
      rule.yearsFrom === b[i].yearsFrom && rule.yearsTo === b[i].yearsTo && rule.days === b[i].days,
  );

// ---------------------------------------------------------------------------
// Días festivos de ley (LFT art. 74)
// ---------------------------------------------------------------------------

/** El n-ésimo lunes de un mes ('YYYY-MM-DD'). */
function nthMonday(year: number, month: number, nth: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const day = 1 + ((8 - first) % 7) + (nth - 1) * 7;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Los descansos obligatorios de un año según la Ley Federal del Trabajo
 * (art. 74). El 1 de octubre solo cuenta cada seis años (transmisión del Poder
 * Ejecutivo: 2024, 2030…). No incluye la jornada electoral, que la fija la
 * autoridad en cada elección.
 */
export function officialHolidays(year: number): { date: string; name: string }[] {
  const list = [
    { date: `${year}-01-01`, name: 'Año Nuevo' },
    { date: nthMonday(year, 2, 1), name: 'Día de la Constitución' },
    { date: nthMonday(year, 3, 3), name: 'Natalicio de Benito Juárez' },
    { date: `${year}-05-01`, name: 'Día del Trabajo' },
    { date: `${year}-09-16`, name: 'Día de la Independencia' },
    { date: nthMonday(year, 11, 3), name: 'Día de la Revolución' },
    { date: `${year}-12-25`, name: 'Navidad' },
  ];
  if (year >= 2024 && (year - 2024) % 6 === 0) {
    list.push({ date: `${year}-10-01`, name: 'Transmisión del Poder Ejecutivo Federal' });
  }
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Los festivos de ley de ese año que todavía se pueden cargar: futuros y que
 * no estén ya en la lista (activos o no, y contando los que se repiten cada año
 * por su día y mes).
 */
export function missingOfficialHolidays(
  year: number,
  existing: readonly Pick<Holiday, 'date' | 'recurring'>[],
  today: string,
): { date: string; name: string }[] {
  const taken = new Set<string>();
  for (const holiday of existing) {
    taken.add(holiday.recurring ? `${year}${holiday.date.slice(4)}` : holiday.date);
  }
  return officialHolidays(year).filter((h) => h.date > today && !taken.has(h.date));
}
