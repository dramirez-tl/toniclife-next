'use client';

// ViaticoFileThumb - Miniatura de un comprobante de viáticos (30-dic-2026).
//
// Las fotos se ven en chico (misma URL firmada que usa el visor) y de los PDF se
// dibuja su primera hoja; lo demás (XML, Excel, comprimidos) sale como una ficha
// con su tipo, igual que un PDF que no se pudo leer o que pesa demasiado. Al
// pulsarla se abre el visor en la misma pantalla: ya no se va a otra pestaña.
//
// La URL firmada se pide (y el PDF se dibuja) hasta que la miniatura entra a la
// vista, para no pedir decenas de golpe en una comprobación larga.

import { useEffect, useRef, useState } from 'react';
import {
  Download,
  File as FileGenericIcon,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  FileText,
  ImageOff,
  Loader2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useViaticoFileUrl, useViaticoPdfThumb } from '@/hooks/useViaticos';
import { canThumbPdf } from '@/lib/pdf-thumbnail';
import { cn } from '@/lib/utils';
import { filePreviewKind, fileTypeLabel } from '@/lib/viaticos-file-preview';
import type { ViaticoFile } from '@/types/viaticos';

/** Icono del tipo de archivo (para lo que no se pinta como imagen). */
export function ViaticoFileTypeIcon({ file, className }: { file: ViaticoFile; className?: string }) {
  const mime = (file.mimeType ?? '').toLowerCase();
  const label = fileTypeLabel(file);
  if (label === 'PDF') return <FileText className={className} aria-hidden />;
  if (label === 'XML' || mime.includes('xml')) return <FileCode className={className} aria-hidden />;
  if (label === 'XLSX' || label === 'XLS' || mime.includes('sheet')) {
    return <FileSpreadsheet className={className} aria-hidden />;
  }
  if (label === 'ZIP' || label === 'RAR' || mime.includes('zip') || mime.includes('rar')) {
    return <FileArchive className={className} aria-hidden />;
  }
  if (mime.startsWith('image/')) return <ImageOff className={className} aria-hidden />;
  return <FileGenericIcon className={className} aria-hidden />;
}

/** true desde que el elemento se acerca a la vista (y ya no cambia). */
function useSeen<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
      },
      { rootMargin: '300px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [seen]);
  return { ref, seen };
}

interface ViaticoFileThumbProps {
  viaticoId: string;
  file: ViaticoFile;
  /** Peso y fecha, para el texto al pasar el cursor. */
  detail: string;
  editable: boolean;
  deleting: boolean;
  onOpen: (file: ViaticoFile) => void;
  onDelete: (file: ViaticoFile) => void;
}

export function ViaticoFileThumb({ viaticoId, file, detail, editable, deleting, onOpen, onDelete }: ViaticoFileThumbProps) {
  const kind = filePreviewKind(file);
  const { ref, seen } = useSeen<HTMLLIElement>();
  const signed = useViaticoFileUrl(viaticoId, file.id, kind === 'image' && seen);
  const src = kind === 'image' ? (signed.data?.url ?? null) : null;
  // Primera hoja del PDF, ya dibujada como imagen; mientras llega (o si no se
  // pudo) se ve la ficha «PDF».
  const pdfThumb = useViaticoPdfThumb(viaticoId, file.id, kind === 'pdf' && seen && canThumbPdf(file.sizeBytes));
  const pdfSrc = kind === 'pdf' ? (pdfThumb.data ?? null) : null;

  // Por URL: si llega una nueva (al abrir el visor) se vuelve a intentar.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [painted, setPainted] = useState(false);
  const broken = signed.isError || (!!src && failedSrc === src);
  const showImage = kind === 'image' && !!src && !broken;
  const waiting = kind === 'image' && !broken && !painted;

  const opens = kind === 'other' ? 'Abrir' : 'Ver';

  return (
    <li ref={ref} className="relative min-w-0">
      <button
        type="button"
        aria-label={`${opens} ${file.fileName}`}
        title={`${file.fileName} · ${detail}`}
        onClick={() => onOpen(file)}
        className={cn(
          'group relative block aspect-square w-full overflow-hidden rounded-md border border-border bg-muted outline-none transition-shadow',
          'hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 active:scale-[0.98]',
          kind === 'other' ? 'cursor-pointer' : 'cursor-zoom-in',
        )}
      >
        {waiting && <span aria-hidden className="absolute inset-0 animate-pulse bg-muted-foreground/10" />}
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element -- comprobante privado por URL firmada, sin optimización
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={() => setPainted(true)}
            onError={() => setFailedSrc(src)}
            className={cn('h-full w-full object-cover transition-opacity duration-200', painted ? 'opacity-100' : 'opacity-0')}
          />
        ) : pdfSrc ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- imagen dibujada en el navegador (data URL) */}
            <img
              src={pdfSrc}
              alt=""
              draggable={false}
              data-pdf-thumb=""
              className="h-full w-full bg-white object-cover object-top"
            />
            <span className="absolute bottom-1 left-1 rounded border border-border bg-background/95 px-1 py-px text-[9px] font-semibold leading-none tracking-wide text-foreground shadow-sm">
              PDF
            </span>
          </>
        ) : (
          (kind !== 'image' || broken) && (
            <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-1">
              <ViaticoFileTypeIcon file={file} className="h-7 w-7 text-muted-foreground" />
              <span className="rounded border border-border bg-background px-1.5 py-px text-[10px] font-semibold tracking-wide text-foreground">
                {fileTypeLabel(file)}
              </span>
            </span>
          )
        )}
        <span
          aria-hidden
          className="absolute inset-0 flex items-center justify-center bg-foreground/0 text-background opacity-0 transition-opacity duration-150 group-hover:bg-foreground/35 group-hover:opacity-100 group-focus-visible:bg-foreground/35 group-focus-visible:opacity-100"
        >
          {kind === 'other' ? <Download className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
        </span>
      </button>
      <p className="mt-1 line-clamp-2 [overflow-wrap:anywhere] text-[11px] leading-tight text-foreground" title={file.fileName}>
        {file.fileName}
      </p>
      {editable && (
        <button
          type="button"
          aria-label={`Quitar ${file.fileName}`}
          title="Quitar"
          disabled={deleting}
          onClick={() => onDelete(file)}
          className="absolute right-1 top-1 rounded-full border border-border bg-background/95 p-1 text-muted-foreground shadow-sm outline-none transition-colors hover:text-red-700 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
        </button>
      )}
    </li>
  );
}
