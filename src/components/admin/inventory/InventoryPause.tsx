// InventoryPause — Pausa de inventario para auditoría en Inventario › Existencias.
//
// Operaciones (vía Sistemas, 8-dic-2026): «cuando se seleccione una sucursal
// exista la opción de Pausar para revisar el inventario… que se congelen las
// existencias pero que les deje seguir vendiendo, sin afectar las existencias
// hasta que alguien de Operaciones libere de nuevo esa sucursal».
//
//   <InventoryPauseActions>  botones junto a «Exportar»: Pausar / Ver lo vendido / Liberar
//   <InventoryPauseBanner>   franja naranja con el estado de la pausa
//
// Si el servidor aún no tiene la función (o la migración), no se muestra nada.
//
// Operaciones (10-dic-2026): «que solo pause el stock con las ventas, pero que
// sí puedan hacer movimientos de entradas y salidas y se refleje en su stock».
// Las entradas y salidas se registran con la sucursal en pausa y mueven el
// Total. Ese mismo día confirmaron que también quieren recibir traspasos en
// pausa; enviar traspasos y los conteos siguen detenidos.
'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  ExclamationTriangleIcon,
  ListBulletIcon,
  PauseCircleIcon,
  PlayCircleIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import {
  useInventoryPause,
  useInventoryPauseReleasePreview,
  useInventoryPauseSales,
  useReleaseInventoryPause,
  useStartInventoryPause,
} from '@/hooks/useInventoryPause';
import {
  lastReleaseIsRecent,
  pauseElapsedText,
  pauseErrorMessage,
  pauseMovementsText,
  pauseSaleKindLabel,
  pauseSoldText,
  releaseSummaryText,
  releaseWarnings,
} from '@/lib/inventory/pause';
import { formatDateTimeLocal } from '@/lib/timezone-utils';

const formatNumber = (n: number) => new Intl.NumberFormat('es-MX').format(n);

interface PauseProps {
  branchId: string;
  branchName: string;
  timezone: string;
}

// ============================================================================
// Botones (junto a «Exportar»)
// ============================================================================

export function InventoryPauseActions({
  branchId,
  branchName,
  timezone,
  canManage,
}: PauseProps & { canManage: boolean }) {
  const { data: status } = useInventoryPause(branchId);
  const start = useStartInventoryPause();
  const release = useReleaseInventoryPause();
  const [startOpen, setStartOpen] = useState(false);
  const [note, setNote] = useState('');
  const [salesOpen, setSalesOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);

  if (!status?.ready) return null;

  const confirmStart = async () => {
    try {
      await start.mutateAsync({ branchId, note });
      setStartOpen(false);
      setNote('');
      toast.success(`${branchName}: inventario en pausa. La caja puede seguir vendiendo.`);
    } catch (err) {
      toast.error(pauseErrorMessage(err, 'No se pudo pausar la sucursal'));
    }
  };

  const confirmRelease = async () => {
    try {
      const result = await release.mutateAsync(branchId);
      setReleaseOpen(false);
      toast.success(
        result.movements > 0
          ? `${branchName} liberada: se aplicaron ${result.movements} movimiento(s) de inventario.`
          : `${branchName} liberada. No hubo ventas durante la pausa.`,
      );
    } catch (err) {
      toast.error(pauseErrorMessage(err, 'No se pudo liberar la sucursal'));
    }
  };

  if (!status.active) {
    if (!canManage) return null;
    const blocked = !status.canPause.allowed;
    return (
      <>
        <Button
          variant="outline"
          className="border-orange-400 text-orange-700 hover:bg-orange-50 hover:text-orange-800"
          onClick={() => {
            if (blocked) {
              toast.error(status.canPause.reason ?? 'Esta sucursal no se puede pausar ahora.');
              return;
            }
            setStartOpen(true);
          }}
          title={blocked ? (status.canPause.reason ?? undefined) : 'Congela las existencias; la caja sigue vendiendo'}
          data-testid="pause-start"
        >
          <PauseCircleIcon className="h-5 w-5" />
          Pausar para auditoría
        </Button>
        <ConfirmDialog
          open={startOpen}
          onOpenChange={setStartOpen}
          title={`Pausar el inventario de ${branchName}`}
          description="Para auditar con las existencias congeladas, sin detener la caja."
          confirmLabel="Pausar"
          isPending={start.isPending}
          onConfirm={confirmStart}
        >
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              Las ventas dejan de mover el <strong className="text-foreground">Total</strong> de cada producto: es la
              foto contra la que se audita.
            </li>
            <li>
              La caja sigue vendiendo. Cada venta queda apartada, así que el{' '}
              <strong className="text-foreground">Disponible</strong> sí baja y no se vende lo que ya no hay.
            </li>
            <li>
              Las <strong className="text-foreground">entradas y salidas</strong> sí se pueden registrar: mueven el
              Total en cuanto se aprueban.
            </li>
            <li>
              Los <strong className="text-foreground">traspasos que llegan</strong> sí se pueden recibir: entran al
              Total al recibirlos.
            </li>
            <li>Enviar traspasos y los conteos de esta sucursal se detienen hasta liberar.</li>
            <li>Al liberar se descuenta todo lo vendido y queda en el kardex con la fecha de cada venta.</li>
          </ul>
          <div className="mt-4 space-y-1.5">
            <Label htmlFor="pause-note">Nota (opcional)</Label>
            <Textarea
              id="pause-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="Quién audita o por qué se pausa"
            />
          </div>
        </ConfirmDialog>
      </>
    );
  }

  return (
    <>
      <Button variant="outline" onClick={() => setSalesOpen(true)} data-testid="pause-sales">
        <ListBulletIcon className="h-5 w-5" />
        Ver lo vendido en la pausa
      </Button>
      {canManage && (
        <Button
          className="bg-orange-600 text-white hover:bg-orange-700"
          onClick={() => setReleaseOpen(true)}
          data-testid="pause-release"
        >
          <PlayCircleIcon className="h-5 w-5" />
          Liberar sucursal
        </Button>
      )}
      <PauseSalesDialog
        open={salesOpen}
        onOpenChange={setSalesOpen}
        branchId={branchId}
        branchName={branchName}
        timezone={timezone}
      />
      <ReleaseDialog
        open={releaseOpen}
        onOpenChange={setReleaseOpen}
        branchId={branchId}
        branchName={branchName}
        isPending={release.isPending}
        onConfirm={confirmRelease}
      />
    </>
  );
}

// ============================================================================
// Lo vendido durante la pausa
// ============================================================================

function PauseSalesDialog({
  open,
  onOpenChange,
  branchId,
  branchName,
  timezone,
}: PauseProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const sales = useInventoryPauseSales(branchId, open);
  const rows = sales.data ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Vendido durante la pausa · {branchName}</DialogTitle>
          <DialogDescription>
            Estas piezas siguen en el Total y están apartadas. Se descuentan al liberar la sucursal.
          </DialogDescription>
        </DialogHeader>
        {sales.isLoading ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando…
          </p>
        ) : sales.isError ? (
          <p className="py-4 text-sm text-destructive">{pauseErrorMessage(sales.error, 'No se pudo cargar la lista')}</p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">Todavía no hay ventas durante la pausa.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Folio</th>
                  <th className="py-2 pr-3 font-medium">Hora</th>
                  <th className="py-2 pr-3 font-medium">Qué fue</th>
                  <th className="py-2 pr-3 font-medium">Productos</th>
                  <th className="py-2 text-right font-medium">Piezas</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.kind}-${row.sourceType}-${row.sourceId}`} className="border-b align-top last:border-0">
                    <td className="py-2 pr-3 font-mono text-xs">{row.sourceNumber ?? '—'}</td>
                    <td className="whitespace-nowrap py-2 pr-3">{formatDateTimeLocal(row.occurredAt, timezone)}</td>
                    <td className="py-2 pr-3">{pauseSaleKindLabel(row)}</td>
                    <td className="py-2 pr-3">
                      {row.lines.map((line) => (
                        <span key={line.productId} className="block">
                          <span className="font-mono text-xs text-muted-foreground">{line.code ?? '—'}</span>{' '}
                          {line.name ?? ''} × {formatNumber(line.quantity)}
                        </span>
                      ))}
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums">
                      {row.kind === 'return' ? '+' : ''}
                      {formatNumber(row.units)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Liberar: resumen de lo que se va a descontar + confirmación
// ============================================================================

function ReleaseDialog({
  open,
  onOpenChange,
  branchId,
  branchName,
  isPending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId: string;
  branchName: string;
  isPending: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  const preview = useInventoryPauseReleasePreview(branchId, open);
  const data = preview.data;
  const warnings = data ? releaseWarnings(data) : [];
  const adjusted = data?.adjusted ?? [];
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Liberar ${branchName}`}
      description="Se aplica a las existencias todo lo vendido durante la pausa. No se puede deshacer."
      confirmLabel="Liberar y aplicar"
      isPending={isPending}
      disabled={!data}
      onConfirm={onConfirm}
      contentClassName="max-h-[85vh] overflow-y-auto sm:max-w-2xl"
    >
      {preview.isLoading ? (
        <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Calculando lo que se va a aplicar…
        </p>
      ) : preview.isError || !data ? (
        <p className="py-2 text-sm text-destructive">
          {pauseErrorMessage(preview.error, 'No se pudo calcular lo que se va a aplicar')}
        </p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm font-medium text-foreground" data-testid="release-summary">
            {releaseSummaryText(data)}
          </p>
          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
              <p className="mb-1 flex items-center gap-2 font-semibold">
                <ExclamationTriangleIcon className="h-4 w-4" aria-hidden /> Revisa antes de liberar
              </p>
              <ul className="list-disc space-y-1 pl-5">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {data.products.length > 0 && (
            <div className="max-h-72 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Producto</th>
                    <th className="px-3 py-2 text-right font-medium">Total hoy</th>
                    <th className="px-3 py-2 text-right font-medium">Vendido</th>
                    <th className="px-3 py-2 text-right font-medium">Devuelto</th>
                    <th className="px-3 py-2 text-right font-medium">Total al liberar</th>
                  </tr>
                </thead>
                <tbody>
                  {data.products.map((p) => (
                    <tr key={p.productId} className="border-t">
                      <td className="px-3 py-1.5">
                        <span className="font-mono text-xs text-muted-foreground">{p.code ?? '—'}</span> {p.name ?? ''}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatNumber(p.onHand)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatNumber(p.sold)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {p.returned ? formatNumber(p.returned) : '—'}
                      </td>
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                        {formatNumber(p.finalOnHand)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {adjusted.length > 0 && (
            <div data-testid="release-adjusted">
              <p className="mb-1.5 text-sm font-medium text-foreground">
                Entradas, salidas y traspasos recibidos durante la pausa
                {pauseMovementsText(data) ? ` (${pauseMovementsText(data)})` : ''}
              </p>
              <p className="mb-2 text-xs text-muted-foreground">
                Ya están en el Total: liberar no los cambia. «Entró» suma entradas y traspasos recibidos.
              </p>
              <div className="max-h-56 overflow-y-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Producto</th>
                      <th className="px-3 py-2 text-right font-medium">Total al pausar</th>
                      <th className="px-3 py-2 text-right font-medium">Entró</th>
                      <th className="px-3 py-2 text-right font-medium">Salió</th>
                      <th className="px-3 py-2 text-right font-medium">Total hoy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adjusted.map((p) => (
                      <tr key={p.productId} className="border-t">
                        <td className="px-3 py-1.5">
                          <span className="font-mono text-xs text-muted-foreground">{p.code ?? '—'}</span>{' '}
                          {p.name ?? ''}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{formatNumber(p.atPause)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-emerald-700">
                          {p.entered ? `+${formatNumber(p.entered)}` : '—'}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-red-700">
                          {p.exited ? `−${formatNumber(p.exited)}` : '—'}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{formatNumber(p.now)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Las diferencias de la auditoría se pueden registrar como entrada o salida, antes o después de liberar. Los
            traspasos que llegan también se pueden recibir. Enviar traspasos y los conteos (Inventario › Ajustes) sí
            esperan a que se libere.
          </p>
        </div>
      )}
    </ConfirmDialog>
  );
}

// ============================================================================
// Franja de estado
// ============================================================================

export function InventoryPauseBanner({ branchId, timezone }: Pick<PauseProps, 'branchId' | 'timezone'>) {
  const { data: status } = useInventoryPause(branchId);
  if (!status?.ready) return null;

  if (!status.active || !status.pause) {
    const last = status.last;
    if (!last || !lastReleaseIsRecent(last.releasedAt, new Date())) return null;
    const movements = Number(last.summary?.movements ?? 0);
    const lastMoved = pauseMovementsText(last.summary);
    return (
      <p className="mb-6 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600" data-testid="pause-last">
        Última auditoría: liberada el {formatDateTimeLocal(last.releasedAt, timezone)}
        {last.releasedByName ? ` por ${last.releasedByName}` : ''}.{' '}
        {movements > 0
          ? `Se aplicaron ${movements} movimiento(s) de inventario de lo vendido durante la pausa.`
          : 'No hubo ventas durante la pausa.'}
        {lastMoved ? ` En la pausa hubo ${lastMoved}.` : ''}
      </p>
    );
  }

  const pause = status.pause;
  const moved = pauseMovementsText(pause);
  return (
    <div
      className="mb-6 rounded-lg border-2 border-orange-400 bg-orange-50 px-4 py-3 text-orange-950"
      role="status"
      data-testid="pause-banner"
    >
      <div className="flex flex-wrap items-start gap-3">
        <PauseCircleIcon className="mt-0.5 h-7 w-7 shrink-0 text-orange-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            Auditoría en curso desde {formatDateTimeLocal(pause.startedAt, timezone)}
            {pause.startedByName ? ` · la inició ${pause.startedByName}` : ''}
          </p>
          <p className="mt-0.5 text-sm text-orange-900">
            La caja sigue vendiendo: lo vendido no se descuenta del Total hasta liberar. Vendido durante la pausa:{' '}
            <strong>{pauseSoldText(pause)}</strong>.
          </p>
          <p className="mt-0.5 text-sm text-orange-900" data-testid="pause-movements">
            Las entradas y salidas sí se pueden registrar y los traspasos que llegan sí se pueden recibir: mueven el
            Total al momento
            {moved ? (
              <>
                {' '}
                (en esta pausa: <strong>{moved}</strong>)
              </>
            ) : null}
            . Enviar traspasos y los conteos de esta sucursal están detenidos.
          </p>
          {pause.note && <p className="mt-1 text-sm text-orange-900">Nota: {pause.note}</p>}
          {pause.long && (
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-red-700" data-testid="pause-long">
              <ExclamationTriangleIcon className="h-4 w-4" aria-hidden />
              Lleva más de {pause.warnHours} horas en pausa. No se libera sola: libérala cuando termine la auditoría.
            </p>
          )}
        </div>
        <span className="whitespace-nowrap rounded-full bg-orange-200 px-3 py-1 text-xs font-semibold text-orange-900">
          {pauseElapsedText(pause.hours)}
        </span>
      </div>
    </div>
  );
}
