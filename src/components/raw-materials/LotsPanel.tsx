'use client';

// Lotes de una clave en un almacén (se abre debajo del renglón en Existencias):
// caducidad, cantidad, costo y de dónde llegó cada lote. Con el permiso
// raw_materials:manage se puede retener / liberar un lote y corregir su
// caducidad o su costo (no mueve existencia; el motivo queda en la bitácora).

import { useState } from 'react';
import Link from 'next/link';
import { LockClosedIcon, LockOpenIcon, PencilSquareIcon } from '@heroicons/react/24/outline';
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
import { useBlockRawLot, useRawLots, useUnblockRawLot, useUpdateRawLot } from '@/hooks/useRawMaterials';
import {
  bigUnit,
  costToBase,
  formatDay,
  formatQuantity,
  formatUnitCost,
  isIsoDay,
  parseAmount,
  rawErrorMessage,
} from '@/lib/raw-materials';
import type { RawLot } from '@/types/raw-materials';
import { ExpiryBadge, Pill, Qty } from './RawBits';
import { RAW_BASE } from './RawMaterialsScreen';

interface LotsPanelProps {
  warehouseId: string;
  rawMaterialId: string;
  currencyCode: string;
  canManage: boolean;
}

type LotAction = { type: 'block' | 'unblock' | 'edit'; lot: RawLot };

export function LotsPanel({ warehouseId, rawMaterialId, currencyCode, canManage }: LotsPanelProps) {
  const [showEmpty, setShowEmpty] = useState(false);
  const { data, isLoading, error } = useRawLots({
    warehouseId,
    rawMaterialId,
    filter: showEmpty ? 'all' : 'with_stock',
  });
  const [action, setAction] = useState<LotAction | null>(null);

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }
  if (error) {
    return <p className="text-sm text-red-700">{rawErrorMessage(error, 'No se pudieron cargar los lotes.')}</p>;
  }

  const lots = data?.items ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-700">
          {lots.length === 0
            ? showEmpty
              ? 'Esta clave nunca ha tenido lotes en este almacén.'
              : 'Sin lotes con existencia.'
            : `${lots.length} ${lots.length === 1 ? 'lote' : 'lotes'}${showEmpty ? ' (incluye los que ya se acabaron)' : ' con existencia'} · sale primero el que caduca antes`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowEmpty((v) => !v)}>
            {showEmpty ? 'Solo con existencia' : 'Ver también los agotados'}
          </Button>
          <Link href={`${RAW_BASE}/kardex?insumo=${rawMaterialId}`}>
            <Button type="button" variant="outline" size="sm">
              Ver kardex
            </Button>
          </Link>
        </div>
      </div>

      {lots.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-border bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-border bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <th className="px-3 py-2 font-medium">Lote</th>
                <th className="px-3 py-2 font-medium">Caducidad</th>
                <th className="px-3 py-2 text-right font-medium">Cantidad</th>
                <th className="px-3 py-2 font-medium">Costo</th>
                <th className="px-3 py-2 font-medium">Proveedor</th>
                <th className="px-3 py-2 font-medium">Recibido</th>
                {canManage && <th className="px-3 py-2 text-right font-medium">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {lots.map((lot) => (
                <tr key={lot.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 align-top">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-gray-900">{lot.lotNumber}</span>
                      {lot.status === 'blocked' && (
                        <Pill tone="danger">
                          <LockClosedIcon className="h-3 w-3" />
                          Retenido
                        </Pill>
                      )}
                    </div>
                    {lot.status === 'blocked' && lot.blockReason && (
                      <p className="mt-0.5 max-w-[320px] text-xs text-gray-500">
                        {lot.blockReason}
                        {lot.blockedByName ? ` · ${lot.blockedByName}` : ''}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <ExpiryBadge date={lot.expirationDate} status={lot.expiryStatus} days={lot.daysToExpiry} />
                  </td>
                  <td className="px-3 py-2 text-right align-top">
                    <Qty value={lot.quantity} unit={lot.unit} muted={lot.quantity === 0} />
                  </td>
                  <td className="px-3 py-2 align-top text-gray-700">
                    {lot.unitCost === null ? (
                      <span className="text-gray-400">Sin costo</span>
                    ) : (
                      formatUnitCost(lot.unitCost, lot.unit, currencyCode)
                    )}
                  </td>
                  <td className="px-3 py-2 align-top text-gray-700">
                    {lot.supplierName ?? <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-2 align-top text-gray-700">{formatDay(lot.receivedOn)}</td>
                  {canManage && (
                    <td className="px-3 py-2 text-right align-top">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          title="Corregir caducidad o costo"
                          aria-label={`Corregir el lote ${lot.lotNumber}`}
                          onClick={() => setAction({ type: 'edit', lot })}
                        >
                          <PencilSquareIcon className="h-4 w-4" />
                        </Button>
                        {lot.status === 'blocked' ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            title="Liberar el lote"
                            aria-label={`Liberar el lote ${lot.lotNumber}`}
                            className="text-emerald-700 hover:bg-emerald-50"
                            onClick={() => setAction({ type: 'unblock', lot })}
                          >
                            <LockOpenIcon className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            title="Retener el lote"
                            aria-label={`Retener el lote ${lot.lotNumber}`}
                            className="text-red-700 hover:bg-red-50"
                            onClick={() => setAction({ type: 'block', lot })}
                          >
                            <LockClosedIcon className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {action?.type === 'edit' && (
        <EditLotDialog lot={action.lot} currencyCode={currencyCode} onClose={() => setAction(null)} />
      )}
      {(action?.type === 'block' || action?.type === 'unblock') && (
        <BlockLotDialog lot={action.lot} mode={action.type} onClose={() => setAction(null)} />
      )}
    </div>
  );
}

function LotSummary({ lot }: { lot: RawLot }) {
  return (
    <div className="rounded-md bg-gray-50 p-3 text-sm">
      <p className="font-semibold text-gray-900">
        {lot.code} · lote {lot.lotNumber}
      </p>
      <p className="text-gray-600">{lot.name}</p>
      <p className="mt-1 text-gray-600">
        {formatQuantity(lot.quantity, lot.unit)}
        {lot.expirationDate ? ` · caduca ${formatDay(lot.expirationDate)}` : ' · sin caducidad'}
      </p>
    </div>
  );
}

function BlockLotDialog({ lot, mode, onClose }: { lot: RawLot; mode: 'block' | 'unblock'; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const blockLot = useBlockRawLot();
  const unblockLot = useUnblockRawLot();
  const pending = blockLot.isPending || unblockLot.isPending;
  const reasonOk = reason.trim().length >= 5;

  const confirm = async () => {
    try {
      if (mode === 'block') {
        await blockLot.mutateAsync({ id: lot.id, reason: reason.trim() });
        toast.success(`Lote ${lot.lotNumber} retenido: ya no sale a producción ni se traspasa`);
      } else {
        await unblockLot.mutateAsync(lot.id);
        toast.success(`Lote ${lot.lotNumber} liberado`);
      }
      onClose();
    } catch (err) {
      toast.error(rawErrorMessage(err, mode === 'block' ? 'No se pudo retener el lote' : 'No se pudo liberar el lote'));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'block' ? 'Retener lote' : 'Liberar lote'}</DialogTitle>
          <DialogDescription>
            {mode === 'block'
              ? 'Un lote retenido se sigue contando en la existencia, pero no puede salir a producción ni traspasarse hasta que se libere.'
              : 'El lote vuelve a estar disponible para producción y traspasos.'}
          </DialogDescription>
        </DialogHeader>
        <LotSummary lot={lot} />
        {mode === 'block' ? (
          <div className="space-y-1.5">
            <Label htmlFor="mp-lot-block-reason">Motivo</Label>
            <Textarea
              id="mp-lot-block-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Por ejemplo: en revisión de Calidad"
            />
          </div>
        ) : (
          lot.blockReason && <p className="text-sm text-gray-600">Estaba retenido por: {lot.blockReason}</p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Cerrar
          </Button>
          <Button
            type="button"
            variant={mode === 'block' ? 'destructive' : 'default'}
            onClick={confirm}
            disabled={pending || (mode === 'block' && !reasonOk)}
          >
            {pending ? 'Guardando…' : mode === 'block' ? 'Retener lote' : 'Liberar lote'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditLotDialog({ lot, currencyCode, onClose }: { lot: RawLot; currencyCode: string; onClose: () => void }) {
  const big = bigUnit(lot.unit);
  const [expiration, setExpiration] = useState(lot.expirationDate ?? '');
  const [cost, setCost] = useState(
    lot.unitCost === null ? '' : String(Math.round(lot.unitCost * big.factor * 10_000) / 10_000),
  );
  const [reason, setReason] = useState('');
  const updateLot = useUpdateRawLot();

  const costValue = cost.trim() === '' ? null : parseAmount(cost);
  const costInvalid = cost.trim() !== '' && costValue === null;
  const expirationInvalid = expiration !== '' && !isIsoDay(expiration);
  const expirationMissing = lot.tracksExpiration && expiration === '';
  const canSave = reason.trim().length >= 5 && !costInvalid && !expirationInvalid && !expirationMissing;

  const save = async () => {
    try {
      await updateLot.mutateAsync({
        id: lot.id,
        dto: {
          expirationDate: expiration === '' ? null : expiration,
          unitCost: costValue === null ? null : costToBase(costValue, big.factor),
          reason: reason.trim(),
        },
      });
      toast.success(`Lote ${lot.lotNumber} corregido`);
      onClose();
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo corregir el lote'));
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !updateLot.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Corregir lote</DialogTitle>
          <DialogDescription>
            Cambia la caducidad o el costo del lote. No mueve la existencia; para eso se hace un inventario físico.
          </DialogDescription>
        </DialogHeader>
        <LotSummary lot={lot} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="mp-lot-expiration">Caducidad</Label>
            <Input
              id="mp-lot-expiration"
              type="date"
              value={expiration}
              onChange={(e) => setExpiration(e.target.value)}
              aria-invalid={expirationInvalid || expirationMissing || undefined}
            />
            {expirationMissing && (
              <p className="text-xs text-red-700">Esta clave lleva caducidad en todos sus lotes.</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-lot-cost">
              Costo por {big.value} ({currencyCode})
            </Label>
            <Input
              id="mp-lot-cost"
              inputMode="decimal"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              placeholder="Sin costo"
              aria-invalid={costInvalid || undefined}
              className="text-right tabular-nums"
            />
            {costInvalid && <p className="text-xs text-red-700">Escribe solo el número, sin letras.</p>}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mp-lot-edit-reason">Motivo de la corrección</Label>
          <Textarea
            id="mp-lot-edit-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            rows={2}
            placeholder="Por ejemplo: la etiqueta decía otra fecha"
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={updateLot.isPending}>
            Cerrar
          </Button>
          <Button type="button" onClick={save} disabled={!canSave || updateLot.isPending}>
            {updateLot.isPending ? 'Guardando…' : 'Guardar corrección'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
