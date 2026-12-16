/**
 * Paso pendiente del primer acceso: vincular el correo con un código de 6 dígitos.
 *
 * Quien está en el celular sale a ver su correo y el navegador suele cerrar la pantalla. Antes
 * el avance vivía solo en la pestaña (sessionStorage) y en el estado de la página: al regresar
 * había que empezar de nuevo y pedir otro código. Desde el 15-dic-2026, en cuanto se envía el
 * código el paso se guarda en el navegador (localStorage) por una hora, lo mismo que dura el
 * permiso que da el API (`linkToken`), y la pantalla sigue donde se quedó.
 */
import type { EmailLinkRequired } from "@/services/auth.service";

const PENDING_KEY = "emailLinkRequired";
const CODE_KEY = "emailLinkCode";

/** Lo que dura el permiso del paso en el API (EMAIL_LINK_TOKEN_SECONDS). */
export const PENDING_MINUTES = 60;
/** Espera entre un envío del código y el siguiente. */
export const RESEND_WAIT_SECONDS = 30;

export interface PendingEmailLink extends EmailLinkRequired {
  /** Cuándo se entró con número y contraseña (ms). */
  savedAt: number;
  /** Último envío del código desde este navegador (ms). */
  codeSentAt?: number;
}

type Box = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** El navegador puede negar el almacenamiento (modo privado, cookies bloqueadas): se sigue sin él. */
function box(kind: "localStorage" | "sessionStorage"): Box | null {
  try {
    return typeof window === "undefined" ? null : window[kind];
  } catch {
    return null;
  }
}

function attempt<T>(work: () => T): T | null {
  try {
    return work();
  } catch {
    return null;
  }
}

function parsePending(
  raw: string | null | undefined,
  now: number,
): PendingEmailLink | null {
  if (!raw) return null;
  const data = attempt(() => JSON.parse(raw) as Partial<PendingEmailLink>);
  if (!data || typeof data.linkToken !== "string" || !data.linkToken)
    return null;
  const savedAt = typeof data.savedAt === "number" ? data.savedAt : now;
  if (now - savedAt > PENDING_MINUTES * 60_000) return null;
  return { ...(data as PendingEmailLink), savedAt };
}

/** El paso pendiente, o null si no hay o ya venció (y entonces lo borra). */
export function readPendingEmailLink(
  now = Date.now(),
): PendingEmailLink | null {
  for (const kind of ["localStorage", "sessionStorage"] as const) {
    const raw = attempt(() => box(kind)?.getItem(PENDING_KEY));
    if (!raw) continue;
    const pending = parsePending(raw, now);
    if (pending) return pending;
    attempt(() => box(kind)?.removeItem(PENDING_KEY));
  }
  return null;
}

/**
 * Guarda el paso. Con el código ya enviado va al navegador, para que resista que se cierre la
 * pantalla; antes de eso se queda en la pestaña, porque no hay nada que retomar.
 */
export function savePendingEmailLink(
  data: EmailLinkRequired & { savedAt?: number; codeSentAt?: number },
  now = Date.now(),
): PendingEmailLink {
  const pending: PendingEmailLink = { ...data, savedAt: data.savedAt ?? now };
  for (const kind of ["localStorage", "sessionStorage"] as const) {
    attempt(() => box(kind)?.removeItem(PENDING_KEY));
  }
  const raw = JSON.stringify(pending);
  const kept =
    !!pending.codeSentTo &&
    attempt(() => {
      const local = box("localStorage");
      local?.setItem(PENDING_KEY, raw);
      return !!local;
    });
  if (!kept) attempt(() => box("sessionStorage")?.setItem(PENDING_KEY, raw));
  return pending;
}

export function clearPendingEmailLink(): void {
  for (const kind of ["localStorage", "sessionStorage"] as const) {
    attempt(() => box(kind)?.removeItem(PENDING_KEY));
  }
  attempt(() => box("sessionStorage")?.removeItem(CODE_KEY));
}

/** Solo los dígitos de lo tecleado o pegado ("123 456" → "123456"), máximo 6. */
export function onlyCodeDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, 6);
}

/**
 * Código que trae el botón del correo: `/vincular-correo#c=123456`. Va en el fragmento (#),
 * que no viaja al servidor.
 */
export function readEmailLinkCode(
  hash: string | null | undefined,
): string | null {
  if (!hash) return null;
  const code = attempt(() =>
    new URLSearchParams(hash.replace(/^#/, "")).get("c"),
  );
  return code && /^\d{6}$/.test(code) ? code : null;
}

/**
 * Conserva el código mientras la persona entra otra vez con su número y contraseña; null lo
 * olvida (pidió uno para otro correo).
 */
export function keepEmailLinkCode(code: string | null): void {
  attempt(() =>
    code
      ? box("sessionStorage")?.setItem(CODE_KEY, code)
      : box("sessionStorage")?.removeItem(CODE_KEY),
  );
}

export function readKeptEmailLinkCode(): string | null {
  const code = attempt(() => box("sessionStorage")?.getItem(CODE_KEY));
  return code && /^\d{6}$/.test(code) ? code : null;
}

/**
 * En la entrada: ¿se manda directo a escribir el código? Sí cuando ya se le envió y no llegó
 * con el número de otra persona (en un CEDEA varias entran desde el mismo equipo).
 */
export function shouldResumeEmailLink(
  pending: PendingEmailLink | null,
  prefill: string | null,
): boolean {
  if (!pending?.codeSentTo) return false;
  return (
    !prefill ||
    prefill === String(pending.legacyId) ||
    prefill === pending.codeSentTo
  );
}

/** Segundos que faltan para poder reenviar el código. */
export function resendWait(
  codeSentAt: number | undefined,
  now = Date.now(),
): number {
  if (!codeSentAt) return 0;
  const left = Math.ceil(
    (codeSentAt + RESEND_WAIT_SECONDS * 1000 - now) / 1000,
  );
  return Math.min(Math.max(left, 0), RESEND_WAIT_SECONDS);
}
