// customer-succession.ts — Reglas puras de la pantalla «Sucesión de titular»
// (admin › distribuidor). El servidor es quien decide y valida todo; aquí solo
// está lo que evita subir un expediente para que lo rechacen por un dato que se
// ve a simple vista, y cómo se arma y se lee lo que viaja.

import { CDMX_TZ } from '@/lib/api-error';
import type {
  SuccessionAccessOutcome,
  SuccessionFormValues,
  SuccessionProblem,
} from '@/types/customer-succession';

export const SUCCESSION_PERMISSION = 'customers:succession';

/** Los mismos topes que valida el servidor. */
export const SUCCESSION_FILE_MAX_MB = 20;
export const SUCCESSION_MIN_AGE = 18;
export const SUCCESSION_REASON_MIN = 10;
export const SUCCESSION_REASON_MAX = 500;

export const MARITAL_STATUS_OPTIONS = [
  { value: 'soltero', label: 'Soltero(a)' },
  { value: 'casado', label: 'Casado(a)' },
  { value: 'union_libre', label: 'Unión libre' },
  { value: 'viudo', label: 'Viudo(a)' },
  { value: 'divorciado', label: 'Divorciado(a)' },
] as const;

/** ¿Este usuario ve la sucesión? (El servidor lo vuelve a comprobar en cada llamada.) */
export function canManageSuccession(roles: readonly string[], permissions: readonly string[]): boolean {
  return (
    roles.includes('super_admin') ||
    permissions.includes(SUCCESSION_PERMISSION) ||
    permissions.includes('customers:*')
  );
}

export function emptySuccessionForm(): SuccessionFormValues {
  return {
    reasonCode: 'death',
    eventDate: '',
    relationship: '',
    reason: '',
    confirmNumber: '',
    firstName: '',
    lastName: '',
    mothersLastName: '',
    dateOfBirth: '',
    curp: '',
    email: '',
    phone: '',
    nationality: '',
    maritalStatus: '',
    postalCode: '',
    identificationType: '',
    ineNumber: '',
    removeAddresses: true,
    sendAccessInvite: true,
  };
}

/** Hoy como fecha de negocio (hora Centro), AAAA-MM-DD. */
export function businessTodayIso(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: CDMX_TZ });
}

/** Años cumplidos en `today` (ambas AAAA-MM-DD). */
export function ageOn(birth: string, today: string): number {
  const [by, bm, bd] = birth.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** El número tecleado para confirmar, sin espacios, «#» ni ceros a la izquierda. */
export function sameCustomerNumber(typed: string, customerNumber: string | null | undefined): boolean {
  const norm = (v: string) => v.replace(/[\s#]/g, '').replace(/^0+/, '');
  const a = norm(typed);
  return a.length > 0 && a === norm(customerNumber ?? '');
}

export interface CheckSuccessionOptions {
  customerNumber: string | null | undefined;
  hasFile: boolean;
  today: string;
}

/**
 * Lo que se ve mal antes de mandar. No sustituye al servidor (que revisa CURP,
 * teléfono, correo en otra cuenta, etc.): solo evita el viaje por lo evidente.
 */
export function checkSuccessionForm(
  values: SuccessionFormValues,
  { customerNumber, hasFile, today }: CheckSuccessionOptions,
): SuccessionProblem[] {
  const problems: SuccessionProblem[] = [];
  const add = (field: string, message: string) => problems.push({ field, message });

  if (values.reasonCode === 'death') {
    if (!ISO_DATE.test(values.eventDate)) add('eventDate', 'Captura la fecha de la defunción.');
    else if (values.eventDate > today) add('eventDate', 'La fecha de la defunción no puede ser futura.');
  } else if (values.eventDate && values.eventDate > today) {
    add('eventDate', 'La fecha del hecho no puede ser futura.');
  }
  if (values.relationship.trim().length < 2) {
    add('relationship', 'Indica el parentesco de quien recibe (hija, cónyuge…).');
  }
  const reason = values.reason.trim();
  if (reason.length < SUCCESSION_REASON_MIN) {
    add('reason', `Escribe el motivo y quién lo solicitó (al menos ${SUCCESSION_REASON_MIN} caracteres).`);
  } else if (reason.length > SUCCESSION_REASON_MAX) {
    add('reason', `El motivo no puede pasar de ${SUCCESSION_REASON_MAX} caracteres.`);
  }
  if (!hasFile) add('file', 'Adjunta el expediente (PDF o foto).');

  if (!values.firstName.trim()) add('firstName', 'Captura el nombre de quien recibe.');
  if (!values.lastName.trim()) add('lastName', 'Captura el primer apellido de quien recibe.');
  if (!ISO_DATE.test(values.dateOfBirth)) {
    add('dateOfBirth', 'Captura la fecha de nacimiento de quien recibe.');
  } else if (values.dateOfBirth > today) {
    add('dateOfBirth', 'La fecha de nacimiento no puede ser futura.');
  } else if (ageOn(values.dateOfBirth, today) < SUCCESSION_MIN_AGE) {
    add('dateOfBirth', `Quien recibe debe ser mayor de edad (${SUCCESSION_MIN_AGE} años).`);
  }
  const curp = values.curp.trim();
  if (curp && curp.length !== 18) add('curp', 'La CURP tiene 18 caracteres.');
  const email = values.email.trim();
  if (email && !EMAIL.test(email)) add('email', 'El correo no tiene un formato válido.');

  if (!sameCustomerNumber(values.confirmNumber, customerNumber)) {
    add('confirmNumber', 'Teclea el número de distribuidor de esta ficha para confirmar.');
  }
  return problems;
}

/** El formulario como viaja (multipart): sin campos opcionales vacíos. */
export function buildSuccessionFormData(values: SuccessionFormValues, file: File): FormData {
  const form = new FormData();
  const required: Array<[string, string]> = [
    ['reasonCode', values.reasonCode],
    ['relationship', values.relationship.trim()],
    ['reason', values.reason.trim()],
    // Como lo compara la pantalla (sin espacios ni «#»): el servidor exige el número tal cual.
    ['confirmNumber', values.confirmNumber.replace(/[\s#]/g, '')],
    ['firstName', values.firstName.trim()],
    ['lastName', values.lastName.trim()],
    ['dateOfBirth', values.dateOfBirth],
  ];
  const optional: Array<[string, string]> = [
    ['eventDate', values.eventDate],
    ['mothersLastName', values.mothersLastName.trim()],
    ['curp', values.curp.trim().toUpperCase()],
    ['email', values.email.trim()],
    ['phone', values.phone.trim()],
    ['nationality', values.nationality.trim()],
    ['maritalStatus', values.maritalStatus],
    ['postalCode', values.postalCode.trim()],
    ['identificationType', values.identificationType.trim()],
    ['ineNumber', values.ineNumber.trim()],
  ];
  for (const [key, value] of required) form.append(key, value);
  for (const [key, value] of optional) if (value) form.append(key, value);
  form.append('removeAddresses', values.removeAddresses ? 'true' : 'false');
  form.append('sendAccessInvite', values.sendAccessInvite && values.email.trim() ? 'true' : 'false');
  form.append('file', file, file.name);
  return form;
}

/** Los campos por corregir que contestó el servidor (400 SUCCESSION_INVALID). */
export function successionProblemsOf(err: unknown): SuccessionProblem[] {
  const data = (err as { response?: { data?: { problems?: unknown } } } | null)?.response?.data;
  const raw = data?.problems;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is { field: unknown; message: unknown } => !!p && typeof p === 'object')
    .map((p) => ({ field: String(p.field ?? ''), message: String(p.message ?? '') }))
    .filter((p) => p.message.length > 0);
}

/** Problemas por campo (el primero de cada uno), para pintarlos junto al campo. */
export function problemsByField(problems: readonly SuccessionProblem[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const p of problems) if (!(p.field in map)) map[p.field] = p.message;
  return map;
}

/** Qué decirle a quien aplicó la sucesión sobre el acceso de quien recibe. */
export function accessOutcomeText(outcome: SuccessionAccessOutcome): { ok: boolean; text: string } {
  switch (outcome) {
    case 'invite_sent':
      return {
        ok: true,
        text: 'Se le mandó a su correo el enlace para crear su contraseña (vigente 72 horas).',
      };
    case 'invite_failed':
      return {
        ok: false,
        text: 'La sucesión quedó aplicada, pero el correo con el enlace para crear su contraseña no salió. Reenvíaselo en Usuarios › Distribuidores con «Reenviar invitación de acceso».',
      };
    case 'no_email':
      return {
        ok: false,
        text: 'No se capturó correo: quien recibe todavía no puede entrar al sistema. Cuando lo tengas, captúralo en «Editar» y mándale la invitación en Usuarios › Distribuidores («Reenviar invitación de acceso»).',
      };
    default:
      return {
        ok: false,
        text: 'No se mandó la invitación de acceso. Mándasela en Usuarios › Distribuidores («Reenviar invitación de acceso») cuando corresponda.',
      };
  }
}
