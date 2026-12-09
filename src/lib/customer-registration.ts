// customer-registration.ts - Alta de un distribuidor o cliente desde el admin
// (/admin/distribuidores/nuevo). Reglas puras: qué falta, qué no cuadra y qué se
// manda al API.
//
// Sistemas (Diego, 8-dic-2026), a raíz de un RFC que Tesorería encontró «en 125
// cuentas»: «si puedes mejorar la pantalla de alta de distribuidor también
// estaría genial». Lo que estaba mal en la pantalla:
//   - capturaba el apellido materno y no lo mandaba;
//   - el RFC y la CURP solo SE VEÍAN en mayúsculas: se mandaban como se
//     teclearon y el API los rechaza en minúsculas («RFC inválido»);
//   - el régimen fiscal era texto libre;
//   - nada avisaba que el RFC fuera de otra persona (no cuadra con la CURP) ni
//     que ya estuviera en otras cuentas.
// El RFC del alta es el DEL DISTRIBUIDOR. A quién se le facturan sus compras se
// captura al facturar, no aquí.

import type { CreateCustomerDto } from '@/types/customer';

export type RegistrationType = 'distributor' | 'preferred_customer' | 'final_customer';

export interface RegistrationForm {
  customerType: RegistrationType;
  firstName: string;
  lastName: string;
  lastNameMother: string;
  email: string;
  phone: string;
  birthDate: string;
  rfc: string;
  curp: string;
  /** «El RFC es de esta persona aunque no cuadre con la CURP» (casos raros). */
  rfcConfirmed: boolean;
  taxRegime: string;
  branchId: string;
  countryId: string;
  sponsorId: string;
  /** «Registrar sin patrocinador» (no queda colocado en la red). */
  withoutSponsor: boolean;
  kitType: string;
}

export const EMPTY_REGISTRATION: RegistrationForm = {
  customerType: 'distributor',
  firstName: '',
  lastName: '',
  lastNameMother: '',
  email: '',
  phone: '',
  birthDate: '',
  rfc: '',
  curp: '',
  rfcConfirmed: false,
  taxRegime: '',
  branchId: '',
  countryId: '',
  sponsorId: '',
  withoutSponsor: false,
  kitType: 'basic',
};

/** Los mismos formatos que valida el API (CreateCustomerDto). */
export const RFC_FORMAT = /^[A-Z&Ñ]{3,4}[0-9]{6}[A-Z0-9]{3}$/;
export const CURP_FORMAT = /^[A-Z]{4}[0-9]{6}[HM][A-Z]{5}[A-Z0-9]{2}$/;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Como se guarda: mayúsculas, sin espacios, guiones ni puntos. */
export const cleanOfficialId = (value: string): string => value.toUpperCase().replace(/[\s\-./_]/g, '');

const collapse = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Tipos de kit de inicio (solo el tipo: el kit se cobra en caja con su precio vigente). */
export const KIT_TYPES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'basic', label: 'Básico' },
  { value: 'premium', label: 'Premium' },
  { value: 'preferred', label: 'Preferente' },
];

/** Regímenes del SAT para personas físicas (clave del catálogo, no texto libre). */
export const PERSON_TAX_REGIMES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '605', label: '605 · Sueldos y salarios' },
  { value: '612', label: '612 · Actividades empresariales y profesionales' },
  { value: '626', label: '626 · Régimen Simplificado de Confianza (RESICO)' },
  { value: '621', label: '621 · Incorporación fiscal' },
  { value: '606', label: '606 · Arrendamiento' },
  { value: '608', label: '608 · Demás ingresos' },
  { value: '616', label: '616 · Sin obligaciones fiscales' },
];

/**
 * Fecha de nacimiento que dice la CURP (YYYY-MM-DD) o null si no es una CURP
 * válida. El siglo sale del penúltimo carácter: dígito = 19xx, letra = 20xx.
 */
export function birthDateFromCurp(curp: string): string | null {
  const c = cleanOfficialId(curp);
  if (!CURP_FORMAT.test(c)) return null;
  const yy = Number(c.slice(4, 6));
  const mm = Number(c.slice(6, 8));
  const dd = Number(c.slice(8, 10));
  const year = (/[0-9]/.test(c[16]) ? 1900 : 2000) + yy;
  const date = new Date(Date.UTC(year, mm - 1, dd));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== mm - 1 || date.getUTCDate() !== dd) return null;
  return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/** ¿RFC y CURP son de la misma persona? (2 primeras letras y fecha; igual que el API). */
export function rfcMatchesCurp(rfc: string, curp: string): boolean {
  const r = cleanOfficialId(rfc);
  const c = cleanOfficialId(curp);
  if (r.length !== 13 || c.length !== 18) return false;
  return r.slice(0, 2) === c.slice(0, 2) && r.slice(4, 10) === c.slice(4, 10);
}

/** «19/09/2002» para mensajes. */
const dmy = (iso: string): string => iso.split('-').reverse().join('/');

export type RegistrationField =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'rfc'
  | 'curp'
  | 'birthDate'
  | 'branchId'
  | 'sponsor';

/** Lo que impide guardar, por campo (vacío = todo bien). */
export function registrationProblems(form: RegistrationForm): Partial<Record<RegistrationField, string>> {
  const out: Partial<Record<RegistrationField, string>> = {};
  if (collapse(form.firstName).length < 2) out.firstName = 'Escribe el nombre (al menos 2 letras).';
  if (collapse(form.lastName).length < 2) out.lastName = 'Escribe el apellido paterno (al menos 2 letras).';
  const email = form.email.trim();
  if (!email) out.email = 'Escribe el correo.';
  else if (!EMAIL_FORMAT.test(email)) out.email = 'El correo no tiene formato válido.';

  const rfc = cleanOfficialId(form.rfc);
  const curp = cleanOfficialId(form.curp);
  const curpOk = curp !== '' && CURP_FORMAT.test(curp);
  if (curp && !curpOk) out.curp = 'La CURP no tiene el formato correcto (18 caracteres).';
  if (rfc && !RFC_FORMAT.test(rfc)) {
    out.rfc = 'El RFC no tiene el formato correcto (12 o 13 caracteres).';
  } else if (rfc && curpOk && !rfcMatchesCurp(rfc, curp) && !form.rfcConfirmed) {
    out.rfc =
      'Este RFC no corresponde a la CURP: parece de otra persona. Aquí va el RFC del distribuidor; a quién se le factura se captura al facturar.';
  }

  const fromCurp = curpOk ? birthDateFromCurp(curp) : null;
  if (form.birthDate && fromCurp && form.birthDate !== fromCurp) {
    out.birthDate = `No coincide con la CURP (según la CURP nació el ${dmy(fromCurp)}).`;
  }
  if (!form.branchId) out.branchId = 'Selecciona la sucursal de registro.';
  if (form.customerType === 'distributor' && !form.sponsorId && !form.withoutSponsor) {
    out.sponsor = 'Busca al patrocinador o marca «Registrar sin patrocinador».';
  }
  return out;
}

/** ¿El RFC no cuadra con la CURP? (para ofrecer la casilla de confirmación) */
export function rfcLooksForeign(form: Pick<RegistrationForm, 'rfc' | 'curp'>): boolean {
  const rfc = cleanOfficialId(form.rfc);
  const curp = cleanOfficialId(form.curp);
  return RFC_FORMAT.test(rfc) && CURP_FORMAT.test(curp) && !rfcMatchesCurp(rfc, curp);
}

/** El RFC listo para preguntar si ya está en otras cuentas; null si aún no es un RFC completo. */
export function rfcToCheck(rfc: string): string | null {
  const clean = cleanOfficialId(rfc);
  return RFC_FORMAT.test(clean) ? clean : null;
}

/** «Este RFC ya está en 3 cuentas: #1001, #1002 y #1003.» */
export function rfcInUseMessage(total: number, numbers: ReadonlyArray<string | null | undefined>): string | null {
  if (!Number.isFinite(total) || total <= 0) return null;
  const shown = numbers.filter((n): n is string => !!n).slice(0, 3).map((n) => `#${n}`);
  const list =
    shown.length === 0
      ? ''
      : shown.length === 1
        ? `: ${shown[0]}`
        : `: ${shown.slice(0, -1).join(', ')} y ${shown[shown.length - 1]}`;
  const more = total > shown.length && shown.length > 0 ? ' entre otras' : '';
  return `Este RFC ya está en ${total.toLocaleString('es-MX')} ${total === 1 ? 'cuenta' : 'cuentas'}${list}${more}. Verifica que sea de esta persona.`;
}

/** Lo que se manda al API: sin vacíos, identificadores en mayúsculas y el apellido materno. */
export function buildCreatePayload(form: RegistrationForm, priceTypeId: string): CreateCustomerDto {
  const payload: CreateCustomerDto = {
    firstName: collapse(form.firstName),
    lastName: collapse(form.lastName),
    email: form.email.trim().toLowerCase(),
    priceTypeId,
    branchId: form.branchId,
    customerType: form.customerType,
  };
  const mother = collapse(form.lastNameMother);
  if (mother) payload.lastNameMother = mother;
  if (form.phone) payload.phone = form.phone;
  const curp = cleanOfficialId(form.curp);
  const birthDate = form.birthDate || (curp ? birthDateFromCurp(curp) : null);
  if (birthDate) payload.birthDate = birthDate;
  const rfc = cleanOfficialId(form.rfc);
  if (rfc) payload.rfc = rfc;
  if (curp) payload.curp = curp;
  if (form.taxRegime) payload.taxRegime = form.taxRegime;
  if (form.countryId) payload.countryId = form.countryId;
  if (form.customerType === 'distributor') {
    if (form.sponsorId) payload.sponsorId = form.sponsorId;
    if (form.kitType) payload.kitType = form.kitType;
  }
  return payload;
}
