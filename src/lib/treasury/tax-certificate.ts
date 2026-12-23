// tax-certificate.ts - Reglas puras (sin red ni React) del recuadro «Leer su Constancia de
// Situación Fiscal» del panel de datos del recibo: qué campos del formulario se llenan con lo
// que leyó el servidor, cuándo hay que confirmar que la constancia es de ese distribuidor y los
// textos de cada caso. El servidor ya validó lo leído; aquí solo se decide qué se copia.

import { cleanFiscalId, cleanReceiptName, cleanZip, type PayrollReceiverDraft } from './payroll-receiver';
import type { PayrollReceiverField } from '@/types/payroll-receiver';
import type { TaxCertificateData, TaxCertificateReading } from '@/types/tax-certificate';

/** El mismo tope que valida el servidor. */
export const TAX_CERTIFICATE_MAX_MB = 10;

/**
 * Qué pasa con un campo del formulario al usar la lectura:
 * `fill` estaba vacío y se llena · `replace` tenía otro valor y se sustituye · `same` ya decía
 * lo mismo · `missing` no se leyó en la constancia · `skip` se leyó pero no se copia.
 */
export type CertificateFieldState = 'fill' | 'replace' | 'same' | 'missing' | 'skip';

export interface CertificateFieldRow {
  field: PayrollReceiverField;
  label: string;
  /** Lo leído, como quedaría en el formulario; '' si no se leyó. */
  value: string;
  state: CertificateFieldState;
  /** Lo que hoy dice el formulario, cuando se va a sustituir. */
  current?: string;
  /** Por qué no se copia (`skip`) o qué hacer (`missing`). */
  note?: string;
}

const FIELD_LABEL: Record<PayrollReceiverField, string> = {
  name: 'Nombre en el recibo',
  rfc: 'RFC',
  curp: 'CURP',
  zipCode: 'Código postal',
};

const FIELD_ORDER: readonly PayrollReceiverField[] = ['name', 'rfc', 'curp', 'zipCode'];

/** El recibo de nómina sale a nombre de una persona: una constancia de empresa no lo llena. */
export const isCompanyCertificate = (data: TaxCertificateData | null | undefined): boolean =>
  data?.personType === 'moral' || cleanFiscalId(data?.rfc ?? '').length === 12;

/**
 * Campo por campo, lo que pasaría al usar la lectura sobre lo que hoy dice el formulario.
 * `canEditName`: el servidor admite capturar el nombre del recibo.
 */
export function certificateRows(
  data: TaxCertificateData,
  draft: PayrollReceiverDraft,
  options: { canEditName: boolean },
): CertificateFieldRow[] {
  const company = isCompanyCertificate(data);
  const read: Record<PayrollReceiverField, string> = {
    name: cleanReceiptName(data.name),
    rfc: cleanFiscalId(data.rfc ?? ''),
    curp: cleanFiscalId(data.curp ?? ''),
    zipCode: cleanZip(data.zipCode ?? ''),
  };
  const typed: Record<PayrollReceiverField, string> = {
    name: cleanReceiptName(draft.name),
    rfc: cleanFiscalId(draft.rfc),
    curp: cleanFiscalId(draft.curp),
    zipCode: cleanZip(draft.zipCode),
  };

  return FIELD_ORDER.map((field): CertificateFieldRow => {
    const label = FIELD_LABEL[field];
    const value = read[field];
    if (!value) {
      // Una empresa no tiene CURP: no es un dato que falte.
      if (company && field === 'curp') return { field, label, value, state: 'skip', note: 'Una empresa no tiene CURP.' };
      return { field, label, value, state: 'missing', note: 'No se leyó en la constancia: captúralo a mano.' };
    }
    if (company) {
      return { field, label, value, state: 'skip', note: 'Es de una empresa: el recibo sale a nombre de una persona.' };
    }
    if (field === 'name' && !options.canEditName) {
      return { field, label, value, state: 'skip', note: 'El nombre del recibo sale de su cuenta; aquí no se captura.' };
    }
    if (field === 'zipCode' && value.length !== 5) {
      return { field, label, value, state: 'missing', note: 'No se leyó completo: captúralo a mano.' };
    }
    if (typed[field] === value) return { field, label, value, state: 'same' };
    return typed[field]
      ? { field, label, value, state: 'replace', current: typed[field] }
      : { field, label, value, state: 'fill' };
  });
}

/** Lo que se copia al formulario: solo los campos que se llenan o se sustituyen. */
export function certificatePatch(rows: readonly CertificateFieldRow[]): Partial<PayrollReceiverDraft> {
  const patch: Partial<PayrollReceiverDraft> = {};
  for (const row of rows) {
    if (row.state === 'fill' || row.state === 'replace') patch[row.field] = row.value;
  }
  return patch;
}

/** "nombre, RFC y código postal" (para el aviso de lo que se llenó). */
export function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
}

/** Nombres cortos de los campos que cambian, para el aviso. */
export function appliedLabels(rows: readonly CertificateFieldRow[]): string[] {
  const short: Record<PayrollReceiverField, string> = { name: 'nombre', rfc: 'RFC', curp: 'CURP', zipCode: 'código postal' };
  return rows.filter((r) => r.state === 'fill' || r.state === 'replace').map((r) => short[r.field]);
}

/**
 * La constancia no parece de este distribuidor (otro nombre u otra CURP): antes de usarla, quien
 * captura confirma que sí es suya. Evita llenar una ficha con la constancia de otra persona.
 */
export const needsOwnerConfirmation = (reading: TaxCertificateReading): boolean =>
  reading.checks?.nameMatchesAccount === false || reading.checks?.curpMatchesAccount === false;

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

/** "5 de diciembre de 2026" a partir de AAAA-MM-DD (sin pasar por zonas horarias). */
export function longDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return '';
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} de ${month} de ${m[1]}` : '';
}

/** "5 de diciembre de 2026 · hace 17 días". */
export function issuedLabel(issueDate: string | null | undefined, issuedDaysAgo: number | null | undefined): string {
  const date = longDate(issueDate);
  if (!date) return '';
  if (typeof issuedDaysAgo !== 'number' || issuedDaysAgo < 0) return date;
  const ago = issuedDaysAgo === 0 ? 'hoy' : issuedDaysAgo === 1 ? 'ayer' : `hace ${issuedDaysAgo} días`;
  return `${date} · ${ago}`;
}

const STATUS_WORD: Record<string, string> = {
  pending: 'pendiente de validar',
  rejected: 'rechazada',
  expired: 'vencida',
};

/** Qué pasa con el PDF al usar la lectura, en una frase. */
export function evidenceNote(evidence: TaxCertificateReading['evidence']): string {
  if (evidence.canStore) {
    const previous = evidence.status ? STATUS_WORD[evidence.status] : undefined;
    return previous
      ? `El PDF se guarda en su expediente y sustituye a la constancia que hoy tiene (${previous}); la anterior se conserva en el historial. Queda pendiente de validar.`
      : 'El PDF se guarda en su expediente como su constancia. Queda pendiente de validar.';
  }
  if (evidence.reason === 'validated') {
    return 'Ya tiene una constancia validada en su expediente: este PDF no la sustituye y no se guarda.';
  }
  return 'A su país no se le pide constancia: el PDF no se guarda en su expediente.';
}

type AxiosLikeError = {
  message?: unknown;
  response?: { status?: number; data?: unknown };
};

const FALLBACK = 'No se pudo leer la constancia. Intenta de nuevo o captura los datos a mano.';

/** El error de la lectura, en palabras de quien captura. */
export function readerErrorMessage(err: unknown): string {
  const error = err as AxiosLikeError | null | undefined;
  const status = error?.response?.status;
  if (!error?.response) return 'No hubo respuesta del servidor. Revisa tu conexión e intenta de nuevo.';

  const body = error.response.data;
  const raw = typeof body === 'object' && body !== null ? (body as { message?: unknown }).message : undefined;
  const message = (Array.isArray(raw) ? String(raw[0] ?? '') : typeof raw === 'string' ? raw : '').trim();

  if (status === 403) return 'Tu cuenta no tiene permiso para leer constancias (commissions:validate).';
  if (status === 413) return `El archivo pesa más de ${TAX_CERTIFICATE_MAX_MB} MB.`;
  // Una ruta que no existe contesta «Cannot POST …»: el servidor aún no trae esta función.
  if (status === 404 && (!message || message.startsWith('Cannot '))) {
    return 'El servidor todavía no trae la lectura de constancias. Avisa a Sistemas.';
  }
  const generic = !message || /^(internal server error|bad request|service unavailable|bad gateway)/i.test(message);
  return generic ? FALLBACK : message;
}
