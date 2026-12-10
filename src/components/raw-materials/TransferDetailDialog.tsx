'use client';

// Detalle de un traspaso de materia prima entre almacenes: qué se envió, qué
// llegó y qué faltó. Desde aquí se RECIBE (entra al destino con el mismo lote y
// caducidad; se puede recibir menos de lo enviado) y se CANCELA mientras va en
// camino (todo regresa a los lotes de origen).

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { useCancelRawTransfer, useRawTransfer, useReceiveRawTransfer } from '@/hooks/useRawMaterials';
import {
  captureUnits,
  formatDay,
  formatInstant,
  formatQuantity,
  isIsoDay,
  parseAmount,
  quantityProblem,
  rawErrorMessage,
  toBase,
} from '@/lib/raw-materials';
import type {
  RawTransferDetail,
  RawTransferLine,
  RawTransferReceiveInput,
  RawTransferStatus,
} from '@/types/raw-materials';
import { Pill, Qty, QuantityField, SignedQty } from './RawBits';
import { MovementDetailDialog } from './MovementDetailDialog';

/** Estado de un traspaso tal como se le dice en el almacén. */
export function TransferStatusPill({ status, hasShortage }: { status: RawTransferStatus; hasShortage: boolean }) {
  if (status === 'in_transit') return <Pill tone="info">En camino</Pill>;
  if (status === 'cancelled') return <Pill tone="muted">Cancelado</Pill>;
  return hasShortage ? <Pill tone="warning">Recibido con faltante</Pill> : <Pill tone="ok">Recibido</Pill>;
}

interface TransferDetailDialogProps {
  /** Id del traspaso; null = cerrado. */
  transferId: string | null;
  onClose: () => void;
  /** Almacén elegido en la pantalla (para marcar cuál es «este almacén»). */
  currentWarehouseId: string;
  /** Fecha de negocio según el servidor, AAAA-MM-DD. */
  today: string;
  /** Puede recibir y cancelar traspasos (raw_materials:move). */
  canMove: boolean;
}

type Mode = 'view' | 'receive' | 'cancel';

interface ReceiveLineDraft {
  /** Lo que escribió el usuario, en la unidad de captura. */
  text: string;
  /** kg, g, L, ml o pza. */
  captureUnit: string;
}

interface ReceiveDraft {
  receivedOn: string;
  notes: string;
  lines: Record<string, ReceiveLineDraft>;
}

/** Lo enviado, escrito en la unidad más cómoda (kilos o litros cuando pasa de mil). */
function sentAsCapture(line: RawTransferLine): ReceiveLineDraft {
  const units = captureUnits(line.unit);
  const big = units[0];
  if (big.factor > 1 && line.quantitySent >= big.factor) {
    return { text: String(Math.round((line.quantitySent / big.factor) * 1_000_000) / 1_000_000), captureUnit: big.value };
  }
  const base = units[units.length - 1];
  return { text: String(line.quantitySent), captureUnit: base.value };
}

/** Cantidad recibida de una partida, ya en unidad base, o el problema que tiene. */
function receivedOf(line: RawTransferLine, draft: ReceiveLineDraft | undefined): { base: number | null; problem: string | null } {
  if (!draft) return { base: line.quantitySent, problem: null };
  const factor = captureUnits(line.unit).find((u) => u.value === draft.captureUnit)?.factor ?? 1;
  const amount = parseAmount(draft.text);
  if (amount === null) return { base: null, problem: 'Escribe lo que llegó (0 si no llegó nada).' };
  const base = toBase(amount, factor);
  const problem = quantityProblem(base, line.unit, true);
  if (problem) return { base, problem };
  if (base > line.quantitySent) {
    return { base, problem: `Se enviaron ${formatQuantity(line.quantitySent, line.unit)}: no puede llegar más.` };
  }
  return { base, problem: null };
}

export function TransferDetailDialog({
  transferId,
  onClose,
  currentWarehouseId,
  today,
  canMove,
}: TransferDetailDialogProps) {
  const { data, isLoading, error } = useRawTransfer(transferId);
  const receiveTransfer = useReceiveRawTransfer();
  const cancelTransfer = useCancelRawTransfer();
  const pending = receiveTransfer.isPending || cancelTransfer.isPending;

  const [mode, setMode] = useState<Mode>('view');
  const [receive, setReceive] = useState<ReceiveDraft | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [movementId, setMovementId] = useState<string | null>(null);

  const reset = () => {
    setMode('view');
    setReceive(null);
    setCancelReason('');
    setMovementId(null);
  };

  const close = () => {
    if (pending) return;
    reset();
    onClose();
  };

  const startReceive = () => {
    if (!data) return;
    setReceive({
      receivedOn: today >= data.shippedOn ? today : data.shippedOn,
      notes: '',
      lines: Object.fromEntries(data.lines.map((line) => [line.id, sentAsCapture(line)])),
    });
    setMode('receive');
  };

  const canReceive = !!data?.canReceive && canMove;
  const canCancel = !!data?.canCancel && canMove;

  // ---- Recepción: qué llegó de cada partida --------------------------------
  const received = data && receive ? data.lines.map((line) => ({ line, ...receivedOf(line, receive.lines[line.id]) })) : [];
  const receiveDateProblem = !receive
    ? null
    : !isIsoDay(receive.receivedOn)
      ? 'Elige la fecha en que llegó.'
      : receive.receivedOn > today
        ? 'La fecha no puede ser posterior a hoy.'
        : data && receive.receivedOn < data.shippedOn
          ? `No puede ser anterior al envío (${formatDay(data.shippedOn)}).`
          : null;
  const anyLineProblem = received.some((r) => r.problem !== null);
  const nothingArrived = received.length > 0 && !anyLineProblem && received.every((r) => (r.base ?? 0) <= 0);
  const shortLines = received.filter((r) => r.problem === null && r.base !== null && r.base < r.line.quantitySent);
  const canConfirmReceive = !!receive && !receiveDateProblem && !anyLineProblem && !nothingArrived && !pending;

  const confirmReceive = async () => {
    if (!data || !receive || !canConfirmReceive) return;
    const complete = shortLines.length === 0;
    const dto: RawTransferReceiveInput = {
      receivedOn: receive.receivedOn,
      ...(receive.notes.trim() ? { notes: receive.notes.trim() } : {}),
      // Completo: sin partidas (el API recibe todo lo enviado). Con faltante:
      // van TODAS las partidas con lo que llegó de cada una.
      ...(complete
        ? {}
        : { lines: received.map((r) => ({ lineId: r.line.id, quantityReceived: r.base ?? 0 })) }),
    };
    try {
      await receiveTransfer.mutateAsync({ id: data.id, dto });
      toast.success(
        complete
          ? `Traspaso ${data.folio} recibido completo en ${data.destination.name}`
          : `Traspaso ${data.folio} recibido con faltante en ${shortLines.length} ${shortLines.length === 1 ? 'partida' : 'partidas'}`,
      );
      reset();
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo recibir el traspaso'));
    }
  };

  const confirmCancel = async () => {
    if (!data || cancelReason.trim().length < 5) return;
    try {
      await cancelTransfer.mutateAsync({ id: data.id, reason: cancelReason.trim() });
      toast.success(`Traspaso ${data.folio} cancelado: todo regresó a ${data.origin.name}`);
      reset();
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo cancelar el traspaso'));
    }
  };

  return (
    <Dialog open={!!transferId} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {data ? (
              <>
                <span className="font-mono">{data.folio}</span>
                <span className="font-normal text-gray-600">
                  · {data.origin.name} → {data.destination.name}
                </span>
                <TransferStatusPill status={data.status} hasShortage={data.hasShortage} />
              </>
            ) : (
              'Traspaso'
            )}
          </DialogTitle>
          <DialogDescription>
            {data
              ? `Enviado el ${formatDay(data.shippedOn)} · capturó ${data.createdByName ?? 'sin nombre'} el ${formatInstant(data.createdAt)}`
              : 'Detalle del traspaso'}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error || !data ? (
          <p className="text-sm text-red-700">{rawErrorMessage(error, 'No se pudo cargar el traspaso.')}</p>
        ) : (
          <>
            <TransferHeader data={data} currentWarehouseId={currentWarehouseId} onOpenMovement={setMovementId} />

            {mode === 'receive' && receive ? (
              <div className="space-y-4">
                <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                  Escribe lo que llegó de cada partida. Entra a {data.destination.name} con el mismo lote y caducidad.
                  Lo que falte no entra a ningún almacén: queda a la vista en este traspaso como faltante.
                </div>

                <div className="grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
                  <div className="space-y-1.5">
                    <Label htmlFor="mp-transfer-received-on">Fecha en que llegó</Label>
                    <Input
                      id="mp-transfer-received-on"
                      type="date"
                      value={receive.receivedOn}
                      min={data.shippedOn}
                      max={today}
                      aria-invalid={!!receiveDateProblem || undefined}
                      onChange={(e) => setReceive({ ...receive, receivedOn: e.target.value })}
                    />
                    {receiveDateProblem && <p className="text-xs text-red-700">{receiveDateProblem}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mp-transfer-reception-notes">Notas de la recepción (opcional)</Label>
                    <Textarea
                      id="mp-transfer-reception-notes"
                      value={receive.notes}
                      maxLength={1000}
                      rows={2}
                      placeholder="Por ejemplo: un saco llegó roto"
                      onChange={(e) => setReceive({ ...receive, notes: e.target.value })}
                    />
                  </div>
                </div>

                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b border-border bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                        <th className="px-3 py-2 font-medium">Insumo</th>
                        <th className="px-3 py-2 font-medium">Lote</th>
                        <th className="px-3 py-2 text-right font-medium">Enviado</th>
                        <th className="px-3 py-2 font-medium">Llegó</th>
                      </tr>
                    </thead>
                    <tbody>
                      {received.map(({ line, base, problem }) => {
                        const draft = receive.lines[line.id];
                        const short = problem === null && base !== null && base < line.quantitySent;
                        return (
                          <tr key={line.id} className="border-b border-border last:border-0">
                            <td className="px-3 py-2 align-top">
                              <span className="font-mono font-semibold text-gray-900">{line.code}</span>
                              <p className="max-w-[260px] text-xs text-gray-600">{line.name}</p>
                            </td>
                            <td className="px-3 py-2 align-top">
                              <span className="font-mono text-gray-900">{line.lotNumber}</span>
                              <p className="text-xs text-gray-500">
                                {line.expirationDate ? `Caduca ${formatDay(line.expirationDate)}` : 'Sin caducidad'}
                              </p>
                            </td>
                            <td className="px-3 py-2 text-right align-top">
                              <Qty value={line.quantitySent} unit={line.unit} />
                            </td>
                            <td className="px-3 py-2 align-top">
                              <QuantityField
                                unit={line.unit}
                                value={draft?.text ?? ''}
                                captureUnit={draft?.captureUnit ?? captureUnits(line.unit)[0].value}
                                invalid={problem !== null}
                                disabled={pending}
                                className="w-[190px]"
                                onValueChange={(text) =>
                                  setReceive({
                                    ...receive,
                                    lines: {
                                      ...receive.lines,
                                      [line.id]: { captureUnit: draft?.captureUnit ?? captureUnits(line.unit)[0].value, text },
                                    },
                                  })
                                }
                                onCaptureUnitChange={(captureUnit) =>
                                  setReceive({
                                    ...receive,
                                    lines: { ...receive.lines, [line.id]: { text: draft?.text ?? '', captureUnit } },
                                  })
                                }
                              />
                              {problem && <p className="mt-1 max-w-[230px] text-xs text-red-700">{problem}</p>}
                              {short && base !== null && (
                                <p className="mt-1 text-xs text-amber-700">
                                  Faltan {formatQuantity(line.quantitySent - base, line.unit)}
                                </p>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {nothingArrived && (
                  <p className="text-sm text-red-700">
                    No se puede recibir en cero. Si no llegó nada, cancela el traspaso para que todo regrese al origen.
                  </p>
                )}
              </div>
            ) : (
              <TransferLinesTable data={data} />
            )}

            {mode === 'cancel' && (
              <div className="space-y-1.5 rounded-md border border-red-200 bg-red-50 p-3">
                <Label htmlFor="mp-transfer-cancel-reason">Motivo de la cancelación</Label>
                <Textarea
                  id="mp-transfer-cancel-reason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  maxLength={300}
                  rows={2}
                  placeholder="Por ejemplo: el envío no salió"
                  className="bg-white"
                />
                <p className="text-xs text-gray-600">
                  Todo lo enviado regresa a los mismos lotes de {data.origin.name}. El traspaso queda como cancelado.
                </p>
              </div>
            )}

            {mode === 'view' && data.status === 'received' && canMove && (
              <p className="text-xs text-gray-500">
                Un traspaso recibido ya no se cancela. Si hay que regresar material, se hace con otro traspaso.
              </p>
            )}
          </>
        )}

        <DialogFooter>
          {mode === 'view' ? (
            <>
              <Button type="button" variant="outline" onClick={close}>
                Cerrar
              </Button>
              {canCancel && (
                <Button type="button" variant="destructive" onClick={() => setMode('cancel')}>
                  Cancelar traspaso
                </Button>
              )}
              {canReceive && (
                <Button type="button" onClick={startReceive}>
                  Recibir
                </Button>
              )}
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => !pending && setMode('view')} disabled={pending}>
                Volver
              </Button>
              {mode === 'receive' ? (
                <Button type="button" onClick={confirmReceive} disabled={!canConfirmReceive}>
                  {receiveTransfer.isPending
                    ? 'Recibiendo…'
                    : shortLines.length > 0
                      ? 'Recibir con faltante'
                      : 'Recibir completo'}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={confirmCancel}
                  disabled={cancelReason.trim().length < 5 || pending}
                >
                  {cancelTransfer.isPending ? 'Cancelando…' : 'Confirmar cancelación'}
                </Button>
              )}
            </>
          )}
        </DialogFooter>

        {/* Los movimientos de un traspaso se cancelan desde el traspaso, no sueltos. */}
        <MovementDetailDialog
          movementId={movementId}
          onClose={() => setMovementId(null)}
          canCancel={false}
          onOpenMovement={setMovementId}
        />
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
      <div className="break-words text-sm text-gray-900">{children}</div>
    </div>
  );
}

function TransferHeader({
  data,
  currentWarehouseId,
  onOpenMovement,
}: {
  data: RawTransferDetail;
  currentWarehouseId: string;
  onOpenMovement: (id: string) => void;
}) {
  const warehouse = (ref: { id: string; code: string; name: string }) => (
    <>
      {ref.name}
      {ref.id === currentWarehouseId && <span className="text-gray-500"> (este almacén)</span>}
    </>
  );
  const movement = (ref: { id: string; folio: string }) => (
    <button
      type="button"
      className="font-mono font-semibold text-primary underline-offset-2 hover:underline"
      onClick={() => onOpenMovement(ref.id)}
    >
      {ref.folio}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-md bg-gray-50 p-3 md:grid-cols-3">
        <Field label="Sale de">{warehouse(data.origin)}</Field>
        <Field label="Llega a">{warehouse(data.destination)}</Field>
        <Field label="Partidas">{data.lines.length}</Field>
        <Field label="Enviado">
          {formatDay(data.shippedOn)}
          {data.createdByName ? ` · ${data.createdByName}` : ''}
        </Field>
        <Field label="Recibido">
          {data.receivedOn ? (
            <>
              {formatDay(data.receivedOn)}
              {data.receivedByName ? ` · ${data.receivedByName}` : ''}
            </>
          ) : data.status === 'in_transit' ? (
            <span className="text-gray-500">Todavía en camino</span>
          ) : (
            <span className="text-gray-400">—</span>
          )}
        </Field>
        <Field label="Movimientos">
          {data.outMovement ? <>Salida {movement(data.outMovement)}</> : <span className="text-gray-400">—</span>}
          {data.inMovement && <> · Entrada {movement(data.inMovement)}</>}
        </Field>
        {data.shippingNotes && (
          <div className="col-span-2 md:col-span-3">
            <Field label="Notas del envío">{data.shippingNotes}</Field>
          </div>
        )}
        {data.receptionNotes && (
          <div className="col-span-2 md:col-span-3">
            <Field label="Notas de la recepción">{data.receptionNotes}</Field>
          </div>
        )}
      </div>

      {data.cancelledAt && (
        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          Cancelado el {formatInstant(data.cancelledAt)}
          {data.cancelledByName ? ` por ${data.cancelledByName}` : ''}
          {data.cancelReason ? `: ${data.cancelReason}` : ''}. Todo regresó a {data.origin.name}.
        </p>
      )}
      {data.status === 'received' && data.hasShortage && (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Llegó menos de lo enviado. Lo que faltó salió de {data.origin.name} y no entró a {data.destination.name}.
        </p>
      )}
    </div>
  );
}

function TransferLinesTable({ data }: { data: RawTransferDetail }) {
  const received = data.status === 'received';
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-border bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
            <th className="px-3 py-2 font-medium">Insumo</th>
            <th className="px-3 py-2 font-medium">Lote</th>
            <th className="px-3 py-2 text-right font-medium">Enviado</th>
            <th className="px-3 py-2 text-right font-medium">Recibido</th>
            <th className="px-3 py-2 text-right font-medium">Faltante</th>
          </tr>
        </thead>
        <tbody>
          {data.lines.map((line) => (
            <tr key={line.id} className="border-b border-border last:border-0">
              <td className="px-3 py-2 align-top">
                <span className="font-mono font-semibold text-gray-900">{line.code}</span>
                <p className="max-w-[300px] text-xs text-gray-600">{line.name}</p>
              </td>
              <td className="px-3 py-2 align-top">
                <span className="font-mono text-gray-900">{line.lotNumber}</span>
                <p className="text-xs text-gray-500">
                  {line.expirationDate ? `Caduca ${formatDay(line.expirationDate)}` : 'Sin caducidad'}
                </p>
              </td>
              <td className="px-3 py-2 text-right align-top">
                <Qty value={line.quantitySent} unit={line.unit} />
              </td>
              <td className="px-3 py-2 text-right align-top">
                {line.quantityReceived === null ? (
                  <span className="text-gray-400">{received ? '—' : data.status === 'cancelled' ? 'No se recibió' : 'En camino'}</span>
                ) : (
                  <Qty value={line.quantityReceived} unit={line.unit} muted={line.quantityReceived === 0} />
                )}
              </td>
              <td className="px-3 py-2 text-right align-top">
                {line.shortage === null ? (
                  <span className="text-gray-300">—</span>
                ) : line.shortage > 0 ? (
                  <SignedQty value={-line.shortage} unit={line.unit} />
                ) : (
                  <span className="text-sm text-emerald-700">Completo</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
