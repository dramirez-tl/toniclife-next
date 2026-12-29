// lib/health/sponsor.ts — La liga del distribuidor de la Evaluación de salud.
//
//   /{idioma}-{país}/salud/{número}     ej. /es-mx/salud/123456
//
// El número viaja en la ruta (no en `?ref=`) para que la liga sea corta y sobreviva a los
// acortadores y a WhatsApp. Aquí viven las reglas puras: qué número tiene forma válida, cómo
// se arma la liga y cómo se recuerda 30 días en el navegador a quien atendió a la persona.
// Que el número sea de un distribuidor ACTIVO lo decide el API (`GET /quiz/sponsor/:número`).

import { buildLocale, type CountryCode, type LanguageCode } from '@/i18n/config';
import type { QuizSponsor } from '@/types/quiz';

const NUMBER_RE = /^[0-9]{1,12}$/;

/** Número de distribuidor tal como viaja en la liga, o null si no tiene esa forma. */
export function normalizeSponsorNumber(raw: unknown): string | null {
  const value = (typeof raw === 'string' ? raw : typeof raw === 'number' ? String(raw) : '').trim();
  return NUMBER_RE.test(value) ? value : null;
}

/** Ruta SIN locale: `/salud` o `/salud/{número}` (para `Link`/`router` de next-intl). */
export function healthEvalPath(sponsorNumber?: string | null): string {
  const sponsor = normalizeSponsorNumber(sponsorNumber);
  return sponsor ? `/salud/${sponsor}` : '/salud';
}

/** Liga completa para compartir: `{origen}/{idioma}-{país}/salud/{número}`. */
export function healthEvalUrl(input: {
  origin: string;
  language: LanguageCode;
  country: CountryCode;
  sponsorNumber?: string | null;
}): string {
  const base = input.origin.replace(/\/+$/, '');
  return `${base}/${buildLocale(input.language, input.country)}${healthEvalPath(input.sponsorNumber)}`;
}

// ── Quién atendió a la persona, recordado 30 días ──────────────────────────
export const HEALTH_SPONSOR_KEY = 'toniclife_health_sponsor';
export const HEALTH_SPONSOR_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function browserStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // Navegación privada o almacenamiento bloqueado: la liga funciona igual, solo no se recuerda.
    return null;
  }
}

/** Guarda el distribuidor YA VALIDADO por el API. */
export function rememberSponsor(
  sponsor: QuizSponsor,
  now: number = Date.now(),
  storage: StorageLike | null = browserStorage(),
): void {
  const number = normalizeSponsorNumber(sponsor.number);
  if (!storage || !number) return;
  try {
    storage.setItem(
      HEALTH_SPONSOR_KEY,
      JSON.stringify({
        number,
        displayName: String(sponsor.displayName ?? '').slice(0, 80),
        expiresAt: now + HEALTH_SPONSOR_DAYS * DAY_MS,
      }),
    );
  } catch {
    // Cuota llena: no es motivo para romper la evaluación.
  }
}

/** El distribuidor recordado, si no ha vencido. Lo vencido o ilegible se borra. */
export function recallSponsor(
  now: number = Date.now(),
  storage: StorageLike | null = browserStorage(),
): QuizSponsor | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(HEALTH_SPONSOR_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { number?: unknown; displayName?: unknown; expiresAt?: unknown };
    const number = normalizeSponsorNumber(parsed.number);
    const expiresAt = typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0;
    if (number && expiresAt > now) {
      return { number, displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '' };
    }
  } catch {
    // cae al borrado
  }
  forgetSponsor(storage);
  return null;
}

export function forgetSponsor(storage: StorageLike | null = browserStorage()): void {
  try {
    storage?.removeItem(HEALTH_SPONSOR_KEY);
  } catch {
    // sin almacenamiento no hay nada que borrar
  }
}

/**
 * Qué número se manda a validar: el de la liga si tiene forma de número; si la liga no trae
 * (o trae algo que no es un número), el recordado.
 */
export function sponsorNumberToValidate(
  urlParam: string | null | undefined,
  remembered: QuizSponsor | null,
): string | null {
  return normalizeSponsorNumber(urlParam) ?? remembered?.number ?? null;
}
