'use client';

// Detalle de un movimiento de materia prima (entrada, salida, merma, traspaso o
// ajuste): encabezado, partidas con el saldo del lote antes y después, y la
// cancelación (genera el movimiento inverso; pide raw_materials:adjust).
// «Imprimir» saca la hoja del movimiento en tamaño carta (lib/raw-materials-print)
// para anexarla al archivo del insumo.
//
// Lo abren la lista de movimientos, el kardex, los traspasos y el inventario.

import { useState } from 'react';
import { PrinterIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCancelRawMovement, useRawMovement } from '@/hooks/useRawMaterials';
import { printHtml } from '@/lib/delivery-print';
import { currentFontScale } from '@/lib/preferences';
import { buildMovementSheetHtml } from '@/lib/raw-materials-print';
import {
  formatDay,
  formatInstant,
  formatMoney,
  formatQuantity,
  formatUnitCost,
  rawErrorMessage,
} from '@/lib/raw-materials';
import type { RawMovementDetail, WasteReason } from '@/types/raw-materials';
import { Pill, SignedQty } from './RawBits';

interface MovementDetailDialogProps {
  /** Id del movimiento; null = cerrado. */
  movementId: string | null;
  onClose: () => void;
  /** Puede cancelar movimientos (raw_materials:adjust). */
  canCancel: boolean;
  wasteLabels?: Partial<Record<WasteReason, string>>;
  /** Abre otro movimiento (el que lo cancela, o el que canceló). */
  onOpenMovement?: (id: string) => void;
}

export function MovementDetailDialog({
  movementId,
  onClose,
  canCancel,
  wasteLabels,
  onOpenMovement,
}: MovementDetailDialogProps) {
  const { data, isLoading, error } = useRawMovement(movementId);
  const cancelMovement = useCancelRawMovement();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');

  const close = () => {
    if (cancelMovement.isPending) return;
    setCancelling(false);
    setReason('');
    onClose();
  };

  const print = () => {
    if (!data) return;
    // La ventana de impresión no hereda el tamaño de letra del admin: se manda la preferencia.
    const html = buildMovementSheetHtml(data, { wasteLabels, fontScale: currentFontScale() });
    if (!printHtml(html)) {
      toast.error('El navegador bloqueó la ventana de impresión; permite ventanas emergentes.');
    }
  };

  const confirmCancel = async () => {
    if (!data) return;
    try {
      // El API devuelve el movimiento ORIGINAL ya cancelado; el folio del inverso viene en reversedBy.
      const cancelled = await cancelMovement.mutateAsync({ id: data.id, reason: reason.trim() });
      toast.success(
        cancelled.reversedBy
          ? `Movimiento ${data.folio} cancelado con el ${cancelled.reversedBy.folio}`
          : `Movimiento ${data.folio} cancelado`,
      );
      setCancelling(false);
      setReason('');
      onClose();
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo cancelar el movimiento'));
    }
  };

  return (
    <Dialog open={!!movementId} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {data ? (
              <>
                <span className="font-mono">{data.folio}</span>
                <span className="font-normal text-gray-600">· {data.typeLabel}</span>
                {data.cancelledAt && <Pill tone="danger">Cancelado</Pill>}
                {data.reversalOf && <Pill tone="muted">Cancelación</Pill>}
              </>
            ) : (
              'Movimiento'
            )}
          </DialogTitle>
          <DialogDescription>
            {data
              ? `${data.warehouseName} · ${formatDay(data.occurredOn)} · capturó ${data.createdByName ?? 'sin nombre'} el ${formatInstant(data.createdAt)}`
              : 'Detalle del movimiento'}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error || !data ? (
          <p className="text-sm text-red-700">{rawErrorMessage(error, 'No se pudo cargar el movimiento.')}</p>
        ) : (
          <>
            <MovementHeader data={data} wasteLabels={wasteLabels} onOpenMovement={onOpenMovement} />

            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                    <th className="px-3 py-2 font-medium">Insumo</th>
                    <th className="px-3 py-2 font-medium">Lote</th>
                    <th className="px-3 py-2 text-right font-medium">Cantidad</th>
                    <th className="px-3 py-2 text-right font-medium">Lote: antes → después</th>
                    <th className="px-3 py-2 text-right font-medium">Costo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map((line) => (
                    <tr key={line.id} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 align-top">
                        <span className="font-mono font-semibold text-gray-900">{line.code}</span>
                        <p className="max-w-[280px] text-xs text-gray-600">{line.name}</p>
                        {line.notes && <p className="max-w-[280px] text-xs italic text-gray-500">{line.notes}</p>}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <span className="font-mono text-gray-900">{line.lotNumber}</span>
                        <p className="text-xs text-gray-500">
                          {line.expirationDate ? `Caduca ${formatDay(line.expirationDate)}` : 'Sin caducidad'}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-right align-top">
                        <SignedQty value={line.quantity} unit={line.unit} />
                      </td>
                      <td className="px-3 py-2 text-right align-top tabular-nums text-gray-700">
                        {formatQuantity(line.lotBefore, line.unit)}
                        <span className="text-gray-400"> → </span>
                        <span className="font-semibold text-gray-900">{formatQuantity(line.lotAfter, line.unit)}</span>
                      </td>
                      <td className="px-3 py-2 text-right align-top text-gray-700">
                        {line.unitCost === null ? (
                          <span className="text-gray-300">—</span>
                        ) : (
                          formatUnitCost(line.unitCost, line.unit, data.currencyCode)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.value !== null && (
              <p className="text-right text-sm text-gray-600">
                Valor de las partidas con costo:{' '}
                <span className="font-semibold text-gray-900">{formatMoney(data.value, data.currencyCode)}</span>
              </p>
            )}

            {cancelling && (
              <div className="space-y-1.5 rounded-md border border-red-200 bg-red-50 p-3">
                <Label htmlFor="mp-movement-cancel-reason">Motivo de la cancelación</Label>
                <Textarea
                  id="mp-movement-cancel-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={300}
                  rows={2}
                  placeholder="Por ejemplo: se capturó en la clave equivocada"
                  className="bg-white"
                />
                <p className="text-xs text-gray-600">
                  Se genera un movimiento inverso con las mismas partidas; el original queda marcado como cancelado.
                  Si lo que entró con este movimiento ya se usó, no se puede cancelar.
                </p>
              </div>
            )}
          </>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={close} disabled={cancelMovement.isPending}>
            Cerrar
          </Button>
          {data && !cancelling && (
            <Button type="button" variant="outline" onClick={print}>
              <PrinterIcon className="h-4 w-4" aria-hidden="true" />
              Imprimir
            </Button>
          )}
          {data?.canCancel && canCancel && !cancelling && (
            <Button type="button" variant="destructive" onClick={() => setCancelling(true)}>
              Cancelar movimiento
            </Button>
          )}
          {cancelling && (
            <Button
              type="button"
              variant="destructive"
              onClick={confirmCancel}
              disabled={reason.trim().length < 5 || cancelMovement.isPending}
            >
              {cancelMovement.isPending ? 'Cancelando…' : 'Confirmar cancelación'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
      <p className="break-words text-sm text-gray-900">{children}</p>
    </div>
  );
}

function MovementHeader({
  data,
  wasteLabels,
  onOpenMovement,
}: {
  data: RawMovementDetail;
  wasteLabels?: Partial<Record<WasteReason, string>>;
  onOpenMovement?: (id: string) => void;
}) {
  const related = (ref: { id: string; folio: string }) =>
    onOpenMovement ? (
      <button
        type="button"
        className="font-mono font-semibold text-primary underline-offset-2 hover:underline"
        onClick={() => onOpenMovement(ref.id)}
      >
        {ref.folio}
      </button>
    ) : (
      <span className="font-mono font-semibold">{ref.folio}</span>
    );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-md bg-gray-50 p-3 md:grid-cols-3">
        {data.supplierName && <Field label="Proveedor">{data.supplierName}</Field>}
        {data.supplierInvoice && <Field label="Factura o remisión">{data.supplierInvoice}</Field>}
        {data.internalReference && <Field label="Folio interno">{data.internalReference}</Field>}
        {data.productionLot && <Field label="Lote de producción">{data.productionLot}</Field>}
        {(data.productName || data.productCode) && (
          <Field label="Producto">
            {data.productCode ? `${data.productCode} · ` : ''}
            {data.productName ?? ''}
          </Field>
        )}
        {data.requestedByName && <Field label="Solicitó">{data.requestedByName}</Field>}
        {data.wasteReason && (
          <Field label="Motivo de la merma">{wasteLabels?.[data.wasteReason] ?? data.wasteReason}</Field>
        )}
        {data.transferFolio && <Field label="Traspaso">{data.transferFolio}</Field>}
        {data.countFolio && <Field label="Inventario físico">{data.countFolio}</Field>}
        <Field label="Partidas">{data.lines.length}</Field>
        {data.notes && (
          <div className="col-span-2 md:col-span-3">
            <Field label="Notas">{data.notes}</Field>
          </div>
        )}
      </div>

      {data.cancelledAt && (
        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          Cancelado el {formatInstant(data.cancelledAt)}
          {data.cancelledByName ? ` por ${data.cancelledByName}` : ''}
          {data.cancelReason ? `: ${data.cancelReason}` : ''}
          {data.reversedBy && <> · movimiento inverso {related(data.reversedBy)}</>}
        </p>
      )}
      {data.reversalOf && (
        <p className="rounded-md border border-border bg-gray-50 p-3 text-sm text-gray-700">
          Este movimiento cancela al {related(data.reversalOf)}.
        </p>
      )}
    </div>
  );
}
