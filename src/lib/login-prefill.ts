/**
 * Identificador que llega ya conocido a la pantalla de entrada, p. ej. desde el aviso del
 * portal anterior: `/login#u=88197` o `/login#u=correo%40dominio.com`.
 *
 * Va en el fragmento (#) y no en la consulta (?): el fragmento no viaja al servidor, así
 * que el correo no queda en registros de acceso ni en herramientas de terceros. Solo se
 * acepta lo que puede ser un número de distribuidor o un correo; lo demás se ignora (el
 * valor termina en un campo de texto: nunca se ejecuta ni envía el formulario solo).
 */
export function readLoginPrefill(
  hash: string | null | undefined,
): string | null {
  if (!hash) return null;
  let raw: string | null;
  try {
    raw = new URLSearchParams(hash.replace(/^#/, "")).get("u");
  } catch {
    return null;
  }
  if (!raw) return null;
  const value = raw.trim();
  if (/^\d{1,12}$/.test(value)) return value;
  if (
    value.length <= 150 &&
    /^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]{2,}$/.test(value)
  ) {
    return value.toLowerCase();
  }
  return null;
}
