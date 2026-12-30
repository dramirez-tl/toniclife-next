'use client';

// ViaticoFileViewer - Ventana para ver un comprobante de viáticos sin salir de
// la pantalla (pedido de Sistemas, 30-dic-2026: "que no se tenga que abrir en
// otra pestaña").
//
// - Fotos: completas, con zoom (botones, clic sobre la imagen, Ctrl + rueda,
//   teclas + − 0), se arrastran para moverlas y se pueden girar (los tickets
//   suelen venir de lado).
// - PDF: en el visor del navegador, dentro de la ventana (trae su propio zoom,
//   páginas, imprimir y descargar).
// - Lo que el navegador no pinta (HEIC, XML, Excel, ZIP/RAR): botón para descargar.
// - Con ← y → se recorren todos los comprobantes de la solicitud.
//
// Siempre desde la URL firmada del API (dura 10 min). «Abrir en otra pestaña» y
// «Descargar» piden una recién firmada: sirven aunque la ventana lleve rato abierta.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { toast } from 'sonner';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useViaticoFileUrl } from '@/hooks/useViaticos';
import { viaticosService } from '@/services/viaticos.service';
import { cn } from '@/lib/utils';
import {
  ZOOM_CLICK,
  ZOOM_FIT,
  canZoomIn,
  canZoomOut,
  displaySize,
  filePreviewKind,
  fileTypeLabel,
  neighbors,
  rotate,
  rotatedSize,
  zoomIn,
  zoomLabel,
  zoomOut,
  type Rotation,
  type Size,
} from '@/lib/viaticos-file-preview';
import type { ViaticoFile } from '@/types/viaticos';
import { ViaticoFileTypeIcon } from './ViaticoFileThumb';

/** Un comprobante con lo que el visor dice de él. */
export interface ViaticoViewerEntry {
  file: ViaticoFile;
  /** A qué corresponde: "Recibo · Gasolina · lun 28 dic", "Ficha de devolución"… */
  context: string;
  /** Peso y fecha en que se subió. */
  detail: string;
}

interface ViaticoFileViewerProps {
  viaticoId: string;
  /** Todos los comprobantes, en el orden en que se ven en la pantalla. */
  entries: ViaticoViewerEntry[];
  /** El que se está viendo (se conserva al cerrar, para que la ventana no se vacíe al desvanecerse). */
  fileId: string | null;
  open: boolean;
  onNavigate: (fileId: string) => void;
  onClose: () => void;
}

export function ViaticoFileViewer({ viaticoId, entries, fileId, open, onNavigate, onClose }: ViaticoFileViewerProps) {
  const { index, previous, next } = neighbors(
    entries.map((entry) => entry.file),
    fileId,
  );
  const entry = index >= 0 ? entries[index] : null;
  const file = entry?.file;
  const kind = file ? filePreviewKind(file) : 'other';

  const signed = useViaticoFileUrl(viaticoId, file?.id, open && !!file);
  // Mientras se pide una URL nueva no se usa la anterior: puede estar vencida.
  const url = signed.isFetching ? null : (signed.data?.url ?? null);

  // Fuera de la ventana (otra pestaña o descarga) siempre con una URL recién
  // firmada: la que se está viendo puede llevar más de 10 min abierta.
  const openInTab = async () => {
    if (!file) return;
    // La pestaña se abre dentro del clic (si no, el navegador la bloquea) y se
    // le pone la URL en cuanto llega.
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      toast.error('El navegador bloqueó la pestaña nueva. Permite las ventanas emergentes de este sitio.');
      return;
    }
    try {
      const fresh = await viaticosService.getFileUrl(viaticoId, file.id);
      tab.opener = null;
      tab.location.href = fresh.url;
    } catch {
      tab.close();
      toast.error('No se pudo abrir el archivo.');
    }
  };
  const download = async () => {
    if (!file) return;
    try {
      const fresh = await viaticosService.getFileUrl(viaticoId, file.id);
      // En un marco oculto: la descarga arranca sin sacar a nadie de la pantalla.
      const frame = document.createElement('iframe');
      frame.style.display = 'none';
      frame.src = fresh.url;
      document.body.appendChild(frame);
      window.setTimeout(() => frame.remove(), 60_000);
      toast.success(`Descargando ${file.fileName}`);
    } catch {
      toast.error('No se pudo descargar el archivo.');
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft' && previous) {
      e.preventDefault();
      onNavigate(previous.id);
    } else if (e.key === 'ArrowRight' && next) {
      e.preventDefault();
      onNavigate(next.id);
    }
  };

  return (
    <Dialog
      open={open && !!entry}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onKeyDown={onKeyDown}
        onOpenAutoFocus={(e) => {
          // El foco queda en la ventana (no en un botón): las flechas y el zoom por teclado responden de inmediato.
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        className="flex h-[calc(100dvh-2rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[calc(100dvh-4rem)] sm:max-w-[min(80rem,calc(100%-4rem))]"
      >
        {entry && file && (
          <>
            <header className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border bg-background px-3 py-2 sm:px-4">
              <div className="min-w-0 flex-1 basis-56">
                <DialogTitle className="truncate text-sm font-semibold leading-snug text-foreground" title={file.fileName}>
                  {file.fileName}
                </DialogTitle>
                <DialogDescription className="truncate text-xs">
                  {entry.context} · {entry.detail}
                </DialogDescription>
              </div>

              {entries.length > 1 && (
                <div role="group" aria-label="Cambiar de comprobante" className="flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={!previous}
                    onClick={() => previous && onNavigate(previous.id)}
                    aria-label="Comprobante anterior"
                    title="Anterior (←)"
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <span className="min-w-14 text-center text-xs tabular-nums text-muted-foreground" aria-live="polite">
                    {index + 1} de {entries.length}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={!next}
                    onClick={() => next && onNavigate(next.id)}
                    aria-label="Comprobante siguiente"
                    title="Siguiente (→)"
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                </div>
              )}

              <div className="flex items-center gap-0.5">
                {kind !== 'other' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void openInTab()}
                    aria-label="Abrir en otra pestaña"
                    title="Abrir en otra pestaña"
                  >
                    <ExternalLink aria-hidden />
                  </Button>
                )}
                <DialogClose asChild>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Cerrar" title="Cerrar (Esc)">
                    <X aria-hidden />
                  </Button>
                </DialogClose>
              </div>
            </header>

            <div className="relative min-h-0 flex-1 bg-muted/60">
              {signed.isError && !signed.isFetching ? (
                <StageMessage
                  title="No se pudo abrir el archivo"
                  text="Revisa tu conexión y vuelve a intentar. Si sigue igual, avisa a Sistemas."
                >
                  <Button type="button" variant="outline" size="sm" onClick={() => void signed.refetch()}>
                    Reintentar
                  </Button>
                </StageMessage>
              ) : !url ? (
                <StageLoading label="Abriendo el archivo…" />
              ) : kind === 'image' ? (
                <ImageStage
                  key={`${file.id}|${url}`}
                  file={file}
                  url={url}
                  onRetry={() => void signed.refetch()}
                  onOpenInTab={() => void openInTab()}
                />
              ) : kind === 'pdf' ? (
                <PdfStage key={`${file.id}|${url}`} file={file} url={url} onOpenInTab={() => void openInTab()} />
              ) : (
                <DownloadStage file={file} onDownload={() => void download()} />
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---- Piezas -------------------------------------------------------------------

function StageLoading({ label }: { label: string }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

function StageMessage({
  title,
  text,
  icon,
  children,
}: {
  title: string;
  text?: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
      {icon}
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {text && <p className="mx-auto max-w-sm text-xs text-muted-foreground">{text}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center justify-center gap-2">{children}</div>}
    </div>
  );
}

/** Lo que no se puede pintar: se descarga. El archivo sale con su nombre original. */
function DownloadStage({ file, onDownload }: { file: ViaticoFile; onDownload: () => void }) {
  return (
    <StageMessage
      icon={<ViaticoFileTypeIcon file={file} className="h-12 w-12 text-muted-foreground" />}
      title={`Este archivo (${fileTypeLabel(file)}) no se puede ver aquí`}
      text="Descárgalo para abrirlo en tu equipo."
    >
      <Button type="button" size="sm" onClick={onDownload}>
        <Download aria-hidden />
        Descargar
      </Button>
    </StageMessage>
  );
}

/** PDF en el visor del navegador (zoom, páginas, imprimir y descargar son suyos). */
function PdfStage({ file, url, onOpenInTab }: { file: ViaticoFile; url: string; onOpenInTab: () => void }) {
  return (
    <>
      {/* Queda detrás del PDF: solo se ve mientras carga o si el navegador no lo pinta (algunos celulares). */}
      <StageMessage
        icon={<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />}
        title="Abriendo el PDF…"
        text="Si no aparece en unos segundos, ábrelo en otra pestaña."
      >
        <Button type="button" variant="outline" size="sm" onClick={onOpenInTab}>
          <ExternalLink aria-hidden />
          Abrir en otra pestaña
        </Button>
      </StageMessage>
      <iframe src={url} title={file.fileName} className="absolute inset-0 h-full w-full border-0" />
    </>
  );
}

// Margen alrededor de la imagen. Abajo es mayor: ahí flota la barra de zoom y
// así nunca tapa el pie de un ticket (donde suele venir el total).
const STAGE_PAD = 16;
const STAGE_PAD_BOTTOM = 68;

/** Punto de la imagen que debe quedarse quieto al cambiar el zoom. */
interface Anchor {
  /** Posición dentro de la imagen, de 0 a 1. */
  rx: number;
  ry: number;
  /** Dónde está ese punto en el área visible, en px. */
  vx: number;
  vy: number;
}

/** Ancla en el punto del cursor o, sin él, en el centro del área visible. */
function anchorFor(scroller: HTMLElement | null, box: HTMLElement | null, clientX?: number, clientY?: number): Anchor | null {
  if (!scroller || !box) return null;
  const view = scroller.getBoundingClientRect();
  const image = box.getBoundingClientRect();
  if (image.width <= 0 || image.height <= 0) return null;
  const px = clientX ?? view.left + scroller.clientWidth / 2;
  const py = clientY ?? view.top + scroller.clientHeight / 2;
  return {
    rx: (px - image.left) / image.width,
    ry: (py - image.top) / image.height,
    vx: px - view.left,
    vy: py - view.top,
  };
}

function ImageStage({
  file,
  url,
  onRetry,
  onOpenInTab,
}: {
  file: ViaticoFile;
  url: string;
  onRetry: () => void;
  onOpenInTab: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<Anchor | null>(null);
  const dragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const wheelAtRef = useRef(0);

  const [zoom, setZoom] = useState<number>(ZOOM_FIT);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [natural, setNatural] = useState<Size | null>(null);
  const [area, setArea] = useState<Size | null>(null);
  const [dragging, setDragging] = useState(false);
  const [failed, setFailed] = useState(false);

  // El área útil (sin el margen ni las barras de desplazamiento) cambia con la ventana.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setArea({
        width: rect.width - STAGE_PAD * 2,
        height: rect.height - STAGE_PAD - STAGE_PAD_BOTTOM,
      });
    });
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const size = displaySize(natural, area, zoom, rotation);
  const box = size ? rotatedSize(size, rotation) : null;
  const boxWidth = box?.width ?? 0;
  const boxHeight = box?.height ?? 0;
  const canPan = !!box && !!area && (box.width > area.width || box.height > area.height);

  // Tras cambiar el zoom, el punto ancla vuelve a quedar donde estaba.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    anchorRef.current = null;
    const scroller = scrollerRef.current;
    const image = boxRef.current;
    if (!anchor || !scroller || !image) return;
    const view = scroller.getBoundingClientRect();
    const rect = image.getBoundingClientRect();
    scroller.scrollLeft += rect.left + anchor.rx * rect.width - view.left - anchor.vx;
    scroller.scrollTop += rect.top + anchor.ry * rect.height - view.top - anchor.vy;
  }, [boxWidth, boxHeight]);

  const zoomTo = useCallback(
    (to: number, clientX?: number, clientY?: number) => {
      if (to === zoom) return;
      anchorRef.current = anchorFor(scrollerRef.current, boxRef.current, clientX, clientY);
      setZoom(to);
    },
    [zoom],
  );

  // Ctrl + rueda (o pellizco en el panel táctil) acerca hacia el cursor. Con la
  // rueda sola la imagen se desplaza, como cualquier página.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.timeStamp - wheelAtRef.current < 110) return;
      wheelAtRef.current = e.timeStamp;
      zoomTo(e.deltaY < 0 ? zoomIn(zoom) : zoomOut(zoom), e.clientX, e.clientY);
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, [zoom, zoomTo]);

  // Teclado: + y − cambian el zoom, 0 ajusta a la ventana, G gira.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomTo(zoomIn(zoom));
      } else if (e.key === '-') {
        e.preventDefault();
        zoomTo(zoomOut(zoom));
      } else if (e.key === '0') {
        e.preventDefault();
        zoomTo(ZOOM_FIT);
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        setRotation((r) => rotate(r));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [zoom, zoomTo]);

  // Arrastrar con el ratón mueve la imagen cuando no cabe (en pantalla táctil ya se desplaza sola).
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    if (!canPan || !scroller || e.button !== 0 || e.pointerType === 'touch') return;
    dragRef.current = { x: e.clientX, y: e.clientY, left: scroller.scrollLeft, top: scroller.scrollTop };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const scroller = scrollerRef.current;
    if (!drag || !scroller) return;
    scroller.scrollLeft = drag.left - (e.clientX - drag.x);
    scroller.scrollTop = drag.top - (e.clientY - drag.y);
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
  };

  if (failed) {
    return (
      <StageMessage
        icon={<ViaticoFileTypeIcon file={file} className="h-12 w-12 text-muted-foreground" />}
        title="No se pudo mostrar esta imagen"
        text="Puede que el archivo esté dañado o en un formato que el navegador no abre."
      >
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
        <Button type="button" size="sm" onClick={onOpenInTab}>
          <ExternalLink aria-hidden />
          Abrir en otra pestaña
        </Button>
      </StageMessage>
    );
  }

  return (
    <>
      {!size && <StageLoading label="Cargando la imagen…" />}

      <div ref={scrollerRef} className="absolute inset-0 overflow-auto">
        {/* El margen va en esta capa (no en la que desplaza): así siempre cuenta al llegar a las orillas. */}
        <div
          className="flex min-h-full w-max min-w-full"
          style={{ padding: STAGE_PAD, paddingBottom: STAGE_PAD_BOTTOM }}
        >
          <div
            ref={boxRef}
            className={cn(
              'relative m-auto shrink-0 touch-pan-x touch-pan-y select-none',
              canPan ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : zoom <= ZOOM_FIT ? 'cursor-zoom-in' : '',
            )}
            style={box ? { width: box.width, height: box.height } : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onClick={(e) => {
              // Ajustada (o más chica), un clic acerca a ese punto. Ya acercada, el
              // clic no hace nada: se arrastra, y se regresa con «Ajustar» o con 0.
              if (zoom <= ZOOM_FIT) zoomTo(ZOOM_CLICK, e.clientX, e.clientY);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- comprobante privado por URL firmada, sin optimización */}
            <img
              src={url}
              alt={file.fileName}
              draggable={false}
              onLoad={(e) => {
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) setNatural({ width: naturalWidth, height: naturalHeight });
                else setFailed(true);
              }}
              onError={() => setFailed(true)}
              className={cn(
                'rounded-sm bg-background shadow-sm',
                size ? 'absolute left-1/2 top-1/2 max-w-none' : 'invisible max-h-40 max-w-full',
              )}
              style={
                size
                  ? {
                      width: size.width,
                      height: size.height,
                      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                    }
                  : undefined
              }
            />
          </div>
        </div>
      </div>

      {size && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center px-3">
          <div
            role="toolbar"
            aria-label="Zoom y giro de la imagen"
            className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-border bg-background/95 p-1 shadow-md backdrop-blur"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              disabled={!canZoomOut(zoom)}
              onClick={() => zoomTo(zoomOut(zoom))}
              aria-label="Alejar"
              title="Alejar (−)"
            >
              <ZoomOut aria-hidden />
            </Button>
            <span className="min-w-14 text-center text-xs font-medium tabular-nums text-foreground" aria-live="polite">
              {zoomLabel(zoom)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              disabled={!canZoomIn(zoom)}
              onClick={() => zoomTo(zoomIn(zoom))}
              aria-label="Acercar"
              title="Acercar (+)"
            >
              <ZoomIn aria-hidden />
            </Button>
            <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              disabled={zoom === ZOOM_FIT}
              onClick={() => zoomTo(ZOOM_FIT)}
              aria-label="Ajustar a la ventana"
              title="Ajustar a la ventana (0)"
            >
              <Maximize2 aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              onClick={() => setRotation((r) => rotate(r))}
              aria-label="Girar"
              title="Girar (G)"
            >
              <RotateCw aria-hidden />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
