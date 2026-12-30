// viaticos-file-preview.ts - Lógica pura del visor de comprobantes de viáticos:
// qué se puede ver en pantalla (imagen, PDF) y qué solo se descarga, los pasos
// del zoom y el tamaño con que se pinta la imagen. Sin React: lo usan la
// miniatura y la ventana del visor, y se prueba con vitest.

/** Cómo se muestra un comprobante: imagen con zoom, PDF en el visor del navegador, o solo descarga. */
export type FilePreviewKind = 'image' | 'pdf' | 'other';

/** Extensiones que el navegador sí pinta en un <img>. HEIC/HEIF y TIFF no (solo Safari). */
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif']);
const IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/avif',
]);

/** Extensión en minúsculas, sin el punto ("" si no tiene). */
export function fileExtension(fileName: string | null | undefined): string {
  const name = (fileName ?? '').trim();
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

/**
 * Qué se puede hacer con el archivo en pantalla. Manda el tipo guardado; la
 * extensión solo decide cuando el tipo no dice nada (el celular a veces sube
 * las fotos como "application/octet-stream").
 */
export function filePreviewKind(file: { mimeType?: string | null; fileName?: string | null }): FilePreviewKind {
  const mime = (file.mimeType ?? '').trim().toLowerCase().split(';')[0];
  const ext = fileExtension(file.fileName);
  if (mime === 'application/pdf' || mime === 'application/x-pdf') return 'pdf';
  if (IMAGE_MIMES.has(mime)) return 'image';
  const generic = mime === '' || mime === 'application/octet-stream' || mime === 'binary/octet-stream';
  if (generic) {
    if (ext === 'pdf') return 'pdf';
    if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  }
  return 'other';
}

/** Etiqueta corta del tipo para la miniatura de lo que no es imagen: "PDF", "XML", "ZIP"… */
export function fileTypeLabel(file: { mimeType?: string | null; fileName?: string | null }): string {
  const ext = fileExtension(file.fileName);
  if (ext && ext.length <= 4) return ext.toUpperCase();
  const mime = (file.mimeType ?? '').toLowerCase();
  if (mime === 'application/pdf') return 'PDF';
  if (mime.includes('xml')) return 'XML';
  if (mime.includes('zip')) return 'ZIP';
  if (mime.includes('rar')) return 'RAR';
  if (mime.includes('sheet') || mime.includes('excel')) return 'XLSX';
  if (mime.startsWith('image/')) return 'IMG';
  return 'ARCHIVO';
}

// ---- Zoom -------------------------------------------------------------------
// 1 = la imagen completa ajustada a la ventana. Hacia arriba se acerca (un
// ticket fotografiado con el celular se lee bien entre 3x y 6x).

export const ZOOM_STEPS = [0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8] as const;
export const ZOOM_FIT = 1;
export const ZOOM_MIN = ZOOM_STEPS[0];
export const ZOOM_MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1];
/** A dónde salta un clic sobre la imagen ajustada (un ticket ya se lee). */
export const ZOOM_CLICK = 3;

const EPSILON = 1e-6;

/** Siguiente paso hacia adentro; en el tope se queda. */
export function zoomIn(zoom: number): number {
  return ZOOM_STEPS.find((s) => s > zoom + EPSILON) ?? ZOOM_MAX;
}

/** Siguiente paso hacia afuera; en el mínimo se queda. */
export function zoomOut(zoom: number): number {
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
    if (ZOOM_STEPS[i] < zoom - EPSILON) return ZOOM_STEPS[i];
  }
  return ZOOM_MIN;
}

export const canZoomIn = (zoom: number) => zoom < ZOOM_MAX - EPSILON;
export const canZoomOut = (zoom: number) => zoom > ZOOM_MIN + EPSILON;

/** "100 %", "150 %"… */
export const zoomLabel = (zoom: number) => `${Math.round(zoom * 100)} %`;

/** Peso del archivo: "350 KB", "2.4 MB". */
export const fileSizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

// ---- Tamaño en pantalla -------------------------------------------------------

export interface Size {
  width: number;
  height: number;
}

/** Giro en pasos de 90°, siempre 0, 90, 180 o 270. */
export type Rotation = 0 | 90 | 180 | 270;

export function rotate(rotation: Rotation, clockwise = true): Rotation {
  return ((rotation + (clockwise ? 90 : 270)) % 360) as Rotation;
}

/** El hueco que ocupa la imagen ya girada: a 90° y 270° se cruzan ancho y alto. */
export function rotatedSize(size: Size, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270 ? { width: size.height, height: size.width } : size;
}

/**
 * Tamaño (sin girar) con que se pinta la imagen. Con zoom 1 cabe completa en
 * el área, ya girada, sin agrandar una imagen chica más allá de su tamaño
 * real. Devuelve null mientras no se conozca la imagen o el área.
 */
export function displaySize(natural: Size | null, area: Size | null, zoom: number, rotation: Rotation): Size | null {
  if (!natural || !area) return null;
  if (natural.width <= 0 || natural.height <= 0 || area.width <= 0 || area.height <= 0) return null;
  const turned = rotatedSize(natural, rotation);
  const fit = Math.min(area.width / turned.width, area.height / turned.height, 1);
  const scale = fit * zoom;
  // Hacia abajo: ajustada nunca rebasa el área (un píxel de más haría aparecer las barras).
  return {
    width: Math.max(1, Math.floor(natural.width * scale + EPSILON)),
    height: Math.max(1, Math.floor(natural.height * scale + EPSILON)),
  };
}

// ---- Recorrer los comprobantes -------------------------------------------------

/** Posición del archivo en la lista y sus vecinos (null en las orillas o si no está). */
export function neighbors<T extends { id: string }>(
  list: readonly T[],
  id: string | null | undefined,
): { index: number; previous: T | null; next: T | null } {
  const index = id ? list.findIndex((f) => f.id === id) : -1;
  if (index < 0) return { index: -1, previous: null, next: null };
  return {
    index,
    previous: index > 0 ? list[index - 1] : null,
    next: index < list.length - 1 ? list[index + 1] : null,
  };
}
