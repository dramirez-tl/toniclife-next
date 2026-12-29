// retail-sponsor.ts — «¿Quién te atendió?» del pago (lógica PURA, 29-dic-2026).
//
// Venta al público: quien compra como público puede decir qué distribuidor lo atendió. Llega
// lleno con el de la liga de la Evaluación de salud y se puede cambiar o dejar vacío. NUNCA
// detiene la compra: el API decide a quién se le anota la venta (si el cliente ya quedó
// ligado a un distribuidor, gana ese) y un número que no sirve simplemente no cuenta.

import { normalizeSponsorNumber } from '@/lib/health/sponsor';
import type { QuizSponsor } from '@/types/quiz';

/** Dígitos que acepta el campo (el API guarda hasta 20 caracteres; un número real tiene hasta 12). */
export const SPONSOR_INPUT_MAX = 12;

export interface RetailSponsorDraft {
  /** Lo que hay en el campo: solo dígitos. Vacío = nadie. */
  input: string;
  /** El distribuidor de la liga con el que llegó la persona, si lo hubo. */
  fromLink: QuizSponsor | null;
}

/** Lo que el resumen del pago dice de la venta al público (opcional: un API anterior no lo manda). */
export interface RetailSummarySignal {
  retail?: {
    askSponsor?: boolean;
    sponsor?: { number?: string | null; displayName?: string | null } | null;
  } | null;
}

/** Solo dígitos, recortado: lo que se deja escribir en el campo. */
export function sponsorNumberInput(raw: string): string {
  return raw.replace(/\D+/g, '').slice(0, SPONSOR_INPUT_MAX);
}

/** El campo llega lleno con el distribuidor de la liga (el de la evaluación o el recordado). */
export function initialSponsorDraft(fromLink: QuizSponsor | null | undefined): RetailSponsorDraft {
  const number = normalizeSponsorNumber(fromLink?.number);
  return number
    ? { input: number, fromLink: { number, displayName: fromLink?.displayName ?? '' } }
    : { input: '', fromLink: null };
}

/** ¿Se muestra el campo? Solo con la venta al público encendida y si el API dice que se pregunte. */
export function shouldAskSponsor(retailEnabled: boolean, summary: RetailSummarySignal | null | undefined): boolean {
  return retailEnabled && summary?.retail?.askSponsor === true;
}

/** El API solo manda `retail` a quien compra como público (sin cuenta o con cuenta de cliente). */
export function isPublicBuyer(summary: RetailSummarySignal | null | undefined): boolean {
  return !!summary?.retail;
}

/** El distribuidor al que el cliente ya quedó ligado (se le muestra; no se le pregunta). */
export function boundSponsorName(retailEnabled: boolean, summary: RetailSummarySignal | null | undefined): string | null {
  if (!retailEnabled) return null;
  const name = summary?.retail?.sponsor?.displayName;
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}

export interface RetailSponsorFields {
  retailSponsorNumber?: string;
  retailSponsorSource?: 'link' | 'typed';
  healthSessionToken?: string;
}

/**
 * Lo que viaja en el pedido. Con la venta al público apagada NO viaja nada (el API rechaza
 * los campos que no conoce). El número va aunque la tienda no haya podido confirmarlo: el
 * API lo revisa y solo lo toma si es de un distribuidor activo.
 */
export function retailSponsorFields(input: {
  retailEnabled: boolean;
  /** Quien compra lo hace como público: sin cuenta, o con cuenta de cliente. */
  publicBuyer: boolean;
  /** El resumen pidió preguntar «¿Quién te atendió?». */
  ask: boolean;
  draft: RetailSponsorDraft;
  healthSessionToken?: string | null;
}): RetailSponsorFields {
  if (!input.retailEnabled || !input.publicBuyer) return {};
  const fields: RetailSponsorFields = {};
  const number = input.ask ? normalizeSponsorNumber(input.draft.input) : null;
  if (number) {
    fields.retailSponsorNumber = number;
    fields.retailSponsorSource = input.draft.fromLink?.number === number ? 'link' : 'typed';
  }
  const token = (input.healthSessionToken ?? '').trim();
  if (token && token.length <= 120) fields.healthSessionToken = token;
  return fields;
}

export type SponsorLookupState = 'empty' | 'checking' | 'found' | 'not_found' | 'unknown';

/**
 * Qué se le dice a la persona bajo el campo. `unknown` = no se pudo consultar (sin red, o
 * muchas consultas seguidas): no es un error suyo y la compra sigue.
 */
export function sponsorLookupState(input: {
  number: string | null;
  /** La consulta está en curso, o el número en el campo aún no es el que se consultó. */
  pending: boolean;
  failed: boolean;
  valid: boolean | undefined;
}): SponsorLookupState {
  if (!input.number) return 'empty';
  if (input.pending) return 'checking';
  if (input.failed) return 'unknown';
  if (input.valid === true) return 'found';
  return input.valid === false ? 'not_found' : 'checking';
}
