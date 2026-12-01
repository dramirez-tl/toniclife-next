'use client';

// RegisterPaymentDialog — «Registrar pago» de un pedido en línea (POST /orders/:id/manual-payment).
//
// Sistemas (Diego, 30-nov-2026): el cliente abrió el pago con tarjeta, no lo terminó y pagó por fuera
// (transferencia, terminal de la sucursal, efectivo). Aquí se captura con qué pagó, el importe (debe
// ser el total) y la referencia opcional; el pedido queda pagado y confirmado para que la sucursal o
// Almacén lo surta, y la liga de pago con tarjeta se cierra. Antes de registrar el sistema dice qué
// va a pasar; lo que no se permite sale con su razón y no deja guardar.

import { useState } from 'react';
import { toast } from 'sonner';
import { ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useRegisterOrderManualPayment } from '@/hooks/useOrders';
import { apiErrorMessage } from '@/lib/api-error';
import {
  initialManualPaymentDraft,
  manualPaymentDoneMessage,
  manualPaymentDraftError,
  manualPaymentInput,
  manualPaymentMoney,
  type ManualPaymentDraft,
} from '@/lib/orders/order-manual-payment';
import type { OrderManualPaymentState } from '@/types/order-manual-payment';

interface RegisterPaymentDialogProps {
  orderId: string;
  state: OrderManualPaymentState;
  onClose: () => void;
}

export function RegisterPaymentDialog({ orderId, state, onClose }: RegisterPaymentDialogProps) {
  const [draft, setDraft] = useState<ManualPaymentDraft>(() => initialManualPaymentDraft(state));
  const register = useRegisterOrderManualPayment();
  const pending = register.isPending;
  const error = state.allowed ? manualPaymentDraftError(draft, state) : null;
  const canSave = state.allowed && !error && !pending;
  const set = (change: Partial<ManualPaymentDraft>) => setDraft((d) => ({ ...d, ...change }));

  const submit = () => {
    if (!canSave) return;
    register.mutate(
      { id: orderId, dto: manualPaymentInput(draft, state) },
      {
        onSuccess: (result) => {
          toast.success(manualPaymentDoneMessage(result));
          for (const warning of result.warnings) toast.warning(warning, { duration: 12000 });
          onClose();
        },
        onError: (err) => {
          toast.error(apiErrorMessage(err, 'No se pudo registrar el pago'), { duration: 10000 });
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogTitle>Registrar pago</DialogTitle>
        <DialogDescription>
          Pedido <span className="font-semibold text-[#3E667D]">{state.orderNumber}</span> · total{' '}
          <span className="font-semibold text-gray-900">{manualPaymentMoney(state.total, state.currencyCode)}</span>
          <span className="mt-1 block text-xs text-gray-500">
            Para el pedido cuyo cliente no terminó su pago con tarjeta y pagó por fuera.
          </span>
        </DialogDescription>

        {!state.allowed ? (
          <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
            {state.blockMessage ?? 'No se puede registrar un pago en este pedido.'}
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="manual-payment-method">Forma de pago</Label>
              <Select value={draft.method} onValueChange={(method) => set({ method })}>
                <SelectTrigger id="manual-payment-method" className="h-9 w-full">
                  <SelectValue placeholder="¿Con qué pagó el cliente?" />
                </SelectTrigger>
                <SelectContent>
                  {state.methods.map((m) => (
                    <SelectItem key={m.code} value={m.code}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="manual-payment-amount">Importe recibido ({state.currencyCode})</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">
                    $
                  </span>
                  <Input
                    id="manual-payment-amount"
                    inputMode="decimal"
                    value={draft.amount}
                    onChange={(e) => set({ amount: e.target.value.slice(0, 15) })}
                    className="h-9 pl-6 text-right"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="manual-payment-reference">Referencia (opcional)</Label>
                <Input
                  id="manual-payment-reference"
                  value={draft.reference}
                  onChange={(e) => set({ reference: e.target.value.slice(0, state.referenceMaxLength) })}
                  placeholder="Folio, autorización…"
                  className="h-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-payment-notes">Nota (opcional)</Label>
              <Textarea
                id="manual-payment-notes"
                value={draft.notes}
                onChange={(e) => set({ notes: e.target.value.slice(0, state.notesMaxLength) })}
                placeholder="Por ejemplo: se cobró en la terminal de la sucursal; pagó por transferencia y mandó su comprobante"
                rows={2}
              />
            </div>

            {error && <p className="text-xs text-amber-700" role="status">{error}</p>}

            <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
              <p className="mb-1 flex items-center gap-1.5 font-medium">
                <InformationCircleIcon className="h-4 w-4" />
                Al registrar:
              </p>
              <ul className="list-disc space-y-1 pl-5">
                {state.effects.map((effect, i) => (
                  <li key={i}>{effect}</li>
                ))}
              </ul>
            </div>
          </>
        )}

        <div className="flex gap-3">
          <Button variant="ghost" className="flex-1" onClick={onClose} disabled={pending}>
            {state.allowed ? 'Cancelar' : 'Cerrar'}
          </Button>
          {state.allowed && (
            <Button className="flex-1" onClick={submit} disabled={!canSave}>
              {pending ? 'Registrando…' : 'Registrar pago'}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
