// receiver-contact.ts - Enlaces para contactar al distribuidor desde el panel
// "Datos del recibo" (Tesorería, 28-nov-2026): el equipo le llama o le escribe
// para pedirle su RFC, CURP o código postal y volver a timbrar. Lógica pura.
//
// Los teléfonos de las cuentas se guardan SIN lada de país (10 dígitos en
// México, Frontera, EE. UU. y Colombia; 8 en Guatemala), así que la lada se
// pone según el país de la cuenta. Si el número no tiene el largo esperado no
// se adivina: se enseña tal cual y no se ofrece WhatsApp.

import { phoneDigits } from '@/lib/network/contact';
import type { ReceiverContactInput } from '@/types/payroll-receiver';

/** Lada y largo del número nacional por país de la cuenta. */
const DIAL: Record<string, { prefix: string; digits: number }> = {
  MX: { prefix: '52', digits: 10 },
  FN: { prefix: '52', digits: 10 },
  US: { prefix: '1', digits: 10 },
  CO: { prefix: '57', digits: 10 },
  GT: { prefix: '502', digits: 8 },
};

export interface ReceiverContactLinks {
  /** Como está guardado (sin espacios a los lados) o null. */
  phone: string | null;
  /** `tel:` para marcar; null si no es marcable. */
  phoneHref: string | null;
  /** `https://wa.me/<lada + número>`; null si no se puede armar con certeza. */
  whatsappHref: string | null;
  email: string | null;
  emailHref: string | null;
}

/**
 * Ladas que el sistema sabe guardar (las mismas del servidor), en el orden en que se ofrecen.
 * `digits` = largo del número nacional.
 */
export const RECEIVER_DIAL_OPTIONS: readonly { dial: string; label: string; digits: number }[] = [
  { dial: '52', label: 'México +52', digits: 10 },
  { dial: '1', label: 'Estados Unidos +1', digits: 10 },
  { dial: '57', label: 'Colombia +57', digits: 10 },
  { dial: '502', label: 'Guatemala +502', digits: 8 },
];

type ContactData = { phone: string | null; phoneCountryCode?: string | null; email: string | null };

/** Lada del teléfono: la guardada; si no hay, la del país de la cuenta; si tampoco, México. */
export function receiverDial(contact: ContactData | null | undefined, countryCode: string | null | undefined): string {
  const stored = (contact?.phoneCountryCode ?? '').replace(/\D+/g, '');
  if (RECEIVER_DIAL_OPTIONS.some((o) => o.dial === stored)) return stored;
  return DIAL[(countryCode ?? '').trim().toUpperCase()]?.prefix ?? '52';
}

/** Número completo con lada (solo dígitos) o null si no se puede saber. */
function internationalDigits(
  digits: string,
  countryCode: string | null | undefined,
  storedDial?: string | null,
): string | null {
  // La lada guardada manda sobre la del país (alguien de EE. UU. con celular de México).
  const stored = RECEIVER_DIAL_OPTIONS.find((o) => o.dial === (storedDial ?? '').replace(/\D+/g, ''));
  if (stored && digits.length === stored.digits) return `${stored.dial}${digits}`;
  const dial = DIAL[(countryCode ?? '').trim().toUpperCase()];
  if (!dial) return null;
  if (digits.length === dial.digits) return `${dial.prefix}${digits}`;
  if (digits.length === dial.prefix.length + dial.digits && digits.startsWith(dial.prefix)) return digits;
  return null;
}

export function receiverContactLinks(
  contact: ContactData | null | undefined,
  countryCode: string | null | undefined,
): ReceiverContactLinks {
  const phone = contact?.phone?.trim() || null;
  const email = contact?.email?.trim() || null;
  const digits = phoneDigits(phone);
  const full = digits ? internationalDigits(digits, countryCode, contact?.phoneCountryCode) : null;
  return {
    phone,
    phoneHref: full ? `tel:+${full}` : digits.length >= 8 ? `tel:${digits}` : null,
    whatsappHref: full ? `https://wa.me/${full}` : null,
    email,
    emailHref: email && /^[^\s@]+@[^\s@]+$/.test(email) ? `mailto:${email}` : null,
  };
}

/** ¿Hay por dónde contactarlo? */
export const hasContact = (links: ReceiverContactLinks): boolean => !!links.phone || !!links.email;

// ---------------------------------------------------------------------------
// Editar el correo, el teléfono y la lada desde el panel (29-nov-2026)
// ---------------------------------------------------------------------------

/** Lo que se teclea en el formulario de contacto. */
export interface ReceiverContactDraft {
  email: string;
  /** Número nacional como se escribe (se limpia al guardar). */
  phone: string;
  /** Lada en dígitos. */
  dial: string;
}

export function contactDraftFrom(
  contact: ContactData | null | undefined,
  countryCode: string | null | undefined,
): ReceiverContactDraft {
  return {
    email: contact?.email?.trim() ?? '',
    phone: contact?.phone?.trim() ?? '',
    dial: receiverDial(contact, countryCode),
  };
}

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

/** Avisos mientras se captura (el servidor vuelve a revisar todo al guardar). */
export function contactDraftErrors(draft: ReceiverContactDraft): { email?: string; phone?: string } {
  const errors: { email?: string; phone?: string } = {};
  const email = draft.email.trim().toLowerCase();
  if (email && !EMAIL_RE.test(email)) errors.email = 'Revisa el correo: debe verse como nombre@dominio.com.';
  const digits = draft.phone.replace(/\D+/g, '');
  const option = RECEIVER_DIAL_OPTIONS.find((o) => o.dial === draft.dial);
  if (digits && option && digits.length !== option.digits) {
    errors.phone = `Son ${option.digits} dígitos, sin la lada (llevas ${digits.length}).`;
  }
  return errors;
}

/**
 * Lo que cambió respecto a lo guardado: solo eso viaja al servidor. Un campo que se dejó vacío no
 * se manda (aquí no se borra el correo ni el teléfono). Si cambió el número o la lada van los dos.
 */
export function contactDraftChanges(
  draft: ReceiverContactDraft,
  contact: ContactData | null | undefined,
  countryCode: string | null | undefined,
): ReceiverContactInput {
  const saved = contactDraftFrom(contact, countryCode);
  const out: ReceiverContactInput = {};
  const email = draft.email.trim().toLowerCase();
  if (email && email !== saved.email.toLowerCase()) out.email = email;
  const digits = draft.phone.replace(/\D+/g, '');
  const savedDigits = saved.phone.replace(/\D+/g, '');
  // Cambiar solo la lada (mismo número) también es un cambio: se compara contra la que abrió el formulario.
  const dialChanged = !!savedDigits && draft.dial !== saved.dial;
  if (digits && (digits !== savedDigits || dialChanged)) {
    out.phone = digits;
    out.phoneCountryCode = draft.dial;
  }
  return out;
}

export const hasContactChanges = (input: ReceiverContactInput): boolean => Object.keys(input).length > 0;

/** Mensaje y campo de un rechazo al guardar el contacto (422 por campo, 409 correo en uso). */
export function readContactSaveError(
  err: unknown,
  fallback = 'No se pudieron guardar los datos de contacto.',
): { message: string; field: 'email' | 'phone' | null } {
  const response = (err as { response?: { status?: number; data?: unknown } } | null)?.response;
  const body = response?.data as { message?: unknown; field?: unknown } | undefined;
  const raw = Array.isArray(body?.message) ? body?.message[0] : body?.message;
  const message = typeof raw === 'string' && raw.trim() ? raw : fallback;
  if (response?.status === 403) {
    return { message: 'Tu cuenta no tiene permiso para editar los datos de contacto (customers:update).', field: null };
  }
  if (response?.status === 409) {
    return { message: 'Ese correo ya lo usa otra cuenta. Pídele otro o revisa si tiene dos cuentas.', field: 'email' };
  }
  const field = body?.field === 'email' ? 'email' : body?.field === 'phone' || body?.field === 'phoneCountryCode' ? 'phone' : null;
  return { message, field };
}
