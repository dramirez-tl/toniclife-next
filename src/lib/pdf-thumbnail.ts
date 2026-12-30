// pdf-thumbnail.ts - Miniatura de la primera hoja de un PDF, dibujada en el navegador (30-dic-2026).
//
// PDF.js (pdfjs-dist) se carga hasta que hace falta la primera miniatura, así que
// no pesa en el resto del admin. El archivo se lee directo de su URL firmada (el
// almacén permite leerlo desde la web) y solo se dibuja la hoja 1, en chico.
//
// Solo navegador: `renderPdfFirstPage` no se llama desde el servidor.

import type { PDFDocumentLoadingTask } from 'pdfjs-dist';

/** Lado corto de la miniatura dibujada, en px: el doble de la casilla de 6rem (pantallas de alta densidad). */
export const PDF_THUMB_SIDE = 192;
/** Un lado nunca pasa de este múltiplo del otro: una tira larguísima no pide un lienzo enorme. */
export const PDF_THUMB_MAX_RATIO = 3;
/** Los PDF más pesados se quedan con su ficha: la miniatura no justifica bajarlos completos. */
export const PDF_THUMB_MAX_BYTES = 8 * 1024 * 1024;

/** ¿Vale la pena dibujarle miniatura a un PDF de este peso? */
export function canThumbPdf(sizeBytes: number | null | undefined): boolean {
  const size = Number(sizeBytes);
  return Number.isFinite(size) && size > 0 && size <= PDF_THUMB_MAX_BYTES;
}

export interface PdfThumbBox {
  /** Escala con la que se dibuja la hoja. */
  scale: number;
  /** Tamaño del lienzo, en px. */
  width: number;
  height: number;
}

/**
 * Lienzo para la miniatura de una hoja: el lado corto mide `side` px (la casilla
 * es cuadrada y la imagen la cubre) y el largo se recorta a `maxRatio` veces el
 * corto. null = la hoja no trae un tamaño válido.
 */
export function pdfThumbBox(
  page: { width: number; height: number },
  side: number = PDF_THUMB_SIDE,
  maxRatio: number = PDF_THUMB_MAX_RATIO,
): PdfThumbBox | null {
  const { width, height } = page;
  if (!(width > 0) || !(height > 0) || !(side > 0) || !(maxRatio >= 1)) return null;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  const scale = side / Math.min(width, height);
  const cap = Math.round(side * maxRatio);
  return {
    scale,
    width: Math.max(1, Math.min(Math.round(width * scale), cap)),
    height: Math.max(1, Math.min(Math.round(height * scale), cap)),
  };
}

type Pdfjs = typeof import('pdfjs-dist');

let pdfjsLoading: Promise<Pdfjs> | null = null;

/** Carga PDF.js una sola vez (la versión «legacy», que también sirve en navegadores no tan nuevos). */
function loadPdfjs(): Promise<Pdfjs> {
  if (!pdfjsLoading) {
    const loading = import('pdfjs-dist/legacy/build/pdf.mjs').then((pdfjs) => {
      // El trabajador sale del mismo paquete (misma versión siempre): el
      // empaquetador lo publica como archivo estático del sitio.
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      return pdfjs;
    });
    // Si no se pudo cargar (red), el siguiente intento vuelve a pedirla.
    loading.catch(() => {
      if (pdfjsLoading === loading) pdfjsLoading = null;
    });
    pdfjsLoading = loading;
  }
  return pdfjsLoading;
}

// De una en una: una comprobación con muchos PDF no pone a trabajar al equipo de golpe.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Dibuja la primera hoja del PDF de `url` y la devuelve como imagen (data URL JPEG).
 * Rechaza si el PDF no se puede leer (dañado, con contraseña, sin red): quien
 * llama se queda con la ficha del archivo.
 */
export function renderPdfFirstPage(url: string, options: { signal?: AbortSignal } = {}): Promise<string> {
  const { signal } = options;
  return inTurn(async () => {
    if (signal?.aborted) throw new DOMException('Miniatura cancelada', 'AbortError');
    const pdfjs = await loadPdfjs();
    const task: PDFDocumentLoadingTask = pdfjs.getDocument({
      url,
      disableAutoFetch: true,
      enableXfa: false,
      verbosity: pdfjs.VerbosityLevel.ERRORS,
    });
    const onAbort = () => {
      void task.destroy().catch(() => undefined);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const natural = page.getViewport({ scale: 1 });
      const box = pdfThumbBox({ width: natural.width, height: natural.height });
      if (!box) throw new Error('La primera hoja no trae tamaño');
      const canvas = document.createElement('canvas');
      canvas.width = box.width;
      canvas.height = box.height;
      await page.render({ canvas, viewport: page.getViewport({ scale: box.scale }) }).promise;
      const image = canvas.toDataURL('image/jpeg', 0.82);
      // Suelta la memoria del lienzo.
      canvas.width = 0;
      canvas.height = 0;
      return image;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      await task.destroy().catch(() => undefined);
    }
  });
}
