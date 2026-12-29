// lib/health/purchase.ts — De la Evaluación de salud al pago.
//
// Cuando la persona agrega al carrito una de sus opciones, el navegador recuerda de QUÉ
// evaluación salió la compra y quién la atendió en ESA evaluación. El pago lo usa para
// proponer «¿Quién te atendió?» ya lleno y para decirle al API qué evaluación terminó en
// venta. Reglas puras; nada de esto decide a quién se le anota la venta (eso es del API).

import { normalizeSponsorNumber } from '@/lib/health/sponsor';
import type { QuizSponsor } from '@/types/quiz';

export const HEALTH_PURCHASE_KEY = 'toniclife_health_purchase';
export const HEALTH_PURCHASE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Tope del API para `healthSessionToken`. */
const TOKEN_MAX = 120;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface HealthPurchase {
  /** Sesión de la evaluación de la que salió la compra. */
  sessionToken: string;
  /** Quien atendió a la persona en esa evaluación (ya validado por el API), si lo hubo. */
  sponsor: QuizSponsor | null;
}

function browserStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // Navegación privada o almacenamiento bloqueado: se compra igual, solo no se recuerda.
    return null;
  }
}

function cleanToken(raw: unknown): string | null {
  const token = typeof raw === 'string' ? raw.trim() : '';
  return token && token.length <= TOKEN_MAX ? token : null;
}

function cleanSponsor(raw: unknown): QuizSponsor | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as { number?: unknown; displayName?: unknown };
  const number = normalizeSponsorNumber(value.number);
  if (!number) return null;
  return { number, displayName: typeof value.displayName === 'string' ? value.displayName.slice(0, 80) : '' };
}

/** Se llama al agregar al carrito una opción de los resultados. */
export function rememberHealthPurchase(
  purchase: { sessionToken?: string | null; sponsor?: QuizSponsor | null },
  now: number = Date.now(),
  storage: StorageLike | null = browserStorage(),
): void {
  const sessionToken = cleanToken(purchase.sessionToken);
  if (!storage || !sessionToken) return;
  try {
    storage.setItem(
      HEALTH_PURCHASE_KEY,
      JSON.stringify({
        sessionToken,
        sponsor: cleanSponsor(purchase.sponsor),
        expiresAt: now + HEALTH_PURCHASE_DAYS * DAY_MS,
      }),
    );
  } catch {
    // Cuota llena: no es motivo para romper la compra.
  }
}

/** La compra recordada, si no ha vencido. Lo vencido o ilegible se borra. */
export function recallHealthPurchase(
  now: number = Date.now(),
  storage: StorageLike | null = browserStorage(),
): HealthPurchase | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(HEALTH_PURCHASE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { sessionToken?: unknown; sponsor?: unknown; expiresAt?: unknown };
    const sessionToken = cleanToken(parsed.sessionToken);
    const expiresAt = typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0;
    if (sessionToken && expiresAt > now) {
      return { sessionToken, sponsor: cleanSponsor(parsed.sponsor) };
    }
  } catch {
    // cae al borrado
  }
  forgetHealthPurchase(storage);
  return null;
}

/** Se llama cuando el pedido ya se creó: la siguiente compra no hereda esta evaluación. */
export function forgetHealthPurchase(storage: StorageLike | null = browserStorage()): void {
  try {
    storage?.removeItem(HEALTH_PURCHASE_KEY);
  } catch {
    // sin almacenamiento no hay nada que borrar
  }
}

// ── «Comprar mis opciones» ─────────────────────────────────────────────────

/**
 * De las opciones elegidas, las que todavía NO están en el carrito. «Comprar mis N opciones»
 * solo agrega estas: quien ya agregó una y luego pide todas no se lleva dos piezas de la misma.
 */
export function missingFromCart<T extends { productId: string }>(
  chosen: readonly T[],
  cartItems: readonly { productId: string; quantity: number }[] | null | undefined,
): T[] {
  const inCart = new Set((cartItems ?? []).filter((item) => item.quantity > 0).map((item) => item.productId));
  const seen = new Set<string>();
  return chosen.filter((option) => {
    if (inCart.has(option.productId) || seen.has(option.productId)) return false;
    seen.add(option.productId);
    return true;
  });
}

// ── Resultados que sobreviven a salir de la página ─────────────────────────

/** Cuántos días se vuelven a abrir solos los resultados de una evaluación terminada. */
export const RESULTS_RESTORE_DAYS = 7;

/**
 * ¿Se abren de una vez los resultados de la evaluación guardada en este navegador (la
 * persona fue a pagar y volvió), en vez de la bienvenida?
 *   · solo una evaluación NUEVA (motor de salud) y TERMINADA;
 *   · terminada hace poco (`RESULTS_RESTORE_DAYS`); sin fecha se da por reciente;
 *   · si la liga trae a OTRO distribuidor, no: esa liga pide una evaluación nueva.
 */
export function shouldRestoreResults(
  status: { status?: string; engine?: string; completedAt?: string | null; referralCode?: string | null } | null | undefined,
  urlSponsorNumber: string | null,
  now: number = Date.now(),
): boolean {
  if (!status || status.status !== 'completed' || status.engine !== 'health') return false;
  if (urlSponsorNumber && normalizeSponsorNumber(status.referralCode) !== urlSponsorNumber) return false;
  if (!status.completedAt) return true;
  const completed = Date.parse(status.completedAt);
  if (!Number.isFinite(completed)) return true;
  return now - completed <= RESULTS_RESTORE_DAYS * DAY_MS;
}

export type StoredEvaluation = 'none' | 'in_progress' | 'completed';

/**
 * Qué ofrece la bienvenida sobre la evaluación guardada en este navegador:
 *   · `in_progress` → «Continuar la evaluación que dejé a medias»;
 *   · `completed`   → «Ver los resultados de mi evaluación anterior» (una terminada no se
 *     puede continuar: antes ese botón fallaba);
 *   · `none`        → nada (no hay, se abandonó o era del quiz anterior).
 * Sin respuesta del estado (el API no contestó) se ofrece continuar, como siempre.
 */
export function storedEvaluationState(
  hasStored: boolean,
  status: { status?: string; engine?: string } | null | undefined,
): StoredEvaluation {
  if (!hasStored) return 'none';
  if (!status) return 'in_progress';
  if (status.engine !== 'health') return 'none';
  if (status.status === 'completed') return 'completed';
  return status.status === 'in_progress' ? 'in_progress' : 'none';
}
