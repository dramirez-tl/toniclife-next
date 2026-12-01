// download.ts - Save-as en el navegador (blob + <a download>) para archivos
// que llegan por API (axios responseType 'blob') o se arman en el cliente.
// Único punto para este patrón: lo usan networkApi, customersService y
// csv-export; no lo dupliques en servicios nuevos.

/**
 * Dispara la descarga de `data` como archivo `filename`. `type` es el MIME del
 * Blob resultante (por defecto CSV UTF-8, el caso más común en el admin).
 */
export function saveBlob(
  data: BlobPart,
  filename: string,
  type = 'text/csv;charset=utf-8;',
): void {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

type BlobErrorLike = { message?: unknown; response?: { status?: number; data?: unknown } };

/**
 * Con `responseType: 'blob'` el cuerpo de un ERROR también llega como Blob, así
 * que quien arma el mensaje no encuentra `code` ni `message` y el motivo del
 * servidor ("el invitado está en Quitados") se pierde. Lee el Blob y devuelve
 * un error equivalente con el cuerpo ya legible (JSON, o el texto tal cual). Si
 * el cuerpo no es un Blob, regresa el mismo error.
 */
export async function withReadableBlobError(err: unknown): Promise<unknown> {
  const original = err as BlobErrorLike | null | undefined;
  const data = original?.response?.data;
  if (typeof Blob === 'undefined' || !(data instanceof Blob)) return err;
  try {
    const text = (await data.text()).trim();
    if (!text) return err;
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Texto plano (un proxy): se deja tal cual.
    }
    return { message: original?.message, response: { status: original?.response?.status, data: parsed } };
  } catch {
    return err;
  }
}

/**
 * Nombre de archivo que propone el servidor en `Content-Disposition`
 * (`attachment; filename="Invitacion-….pdf"`), sin rutas. null si no viene.
 */
export function filenameFromDisposition(header: unknown): string | null {
  if (typeof header !== 'string') return null;
  const match = header.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  if (!match) return null;
  let name = match[1].trim();
  try {
    name = decodeURIComponent(name);
  } catch {
    // Se usa como llegó.
  }
  name = name.replace(/[\\/:*?"<>|]+/g, '-').trim();
  return name || null;
}
