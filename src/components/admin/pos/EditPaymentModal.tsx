'use client';

// EditPaymentModal — corregir el método de pago de una venta POS
// (PATCH /pos/sales/:id/payment-method). Lo usan Reportes › Ventas y la vista
// previa de la factura global (tickets "Por definir", Contabilidad 3-nov-2026).
//
// Sistemas (Diego, 27-nov-2026): el cambio pide MOTIVO y, antes de guardar, el
// sistema dice qué va a pasar (GET …/payment-method/preview): qué corte se
// mueve y, si la venta ya está facturada, qué factura queda por reexpedir o por
// sustituir. Lo que no se permite sale con su razón y no deja guardar. Debajo
// van las correcciones anteriores de la venta.
//
// "Mixto" (Diego, 30-nov-2026): además de un método para toda la venta se
// puede repartir el cobro en varias formas de pago, cada una con su importe.
// El reparto debe sumar exactamente lo cobrado; sirve también para corregir
// una venta que ya era mixta (importes o formas de sus cobros).

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  ExclamationTriangleIcon,
  InformationCircleIcon,
  PlusIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useSalePaymentPreview } from '@/hooks/usePos';
import { apiErrorMessage } from '@/lib/api-error';
import {
  MIXED_METHOD,
  PAYMENT_EDIT_OPTIONS,
  PAYMENT_PART_OPTIONS,
  PAYMENT_REASON_MAX,
  PAYMENT_REASON_MIN,
  PAYMENT_SPLIT_MAX_PARTS,
  canSavePaymentChange,
  cleanReason,
  encodePaymentParts,
  fillMissing,
  initialSplitRows,
  moneyMx,
  paymentChangeSummary,
  reasonMissing,
  sameComposition,
  splitDraftState,
  type SplitDraftRow,
} from '@/lib/pos/payment-changes';
import type { PaymentPart } from '@/types/payment-changes';

import { PAYMENT_METHOD_OPTIONS } from './payment-method-options';

// Se sigue exportando desde aquí para quien ya lo importaba del modal.
export { PAYMENT_METHOD_OPTIONS };

export interface EditPaymentSale {
  id: string;
  saleNumber: string;
  paymentMethod: string;
}

interface EditPaymentModalProps {
  sale: EditPaymentSale | null;
  onClose: () => void;
  /** `payments` = el reparto de "Mixto" (forma de pago + importe); sin él, un solo método para toda la venta. */
  onConfirm: (paymentMethod: string, reason: string, payments?: PaymentPart[]) => void;
  isPending: boolean;
  /** Texto de ayuda bajo el folio (p. ej. qué pasa con la global al definir el cobro). */
  hint?: string;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const optionClass = (active: boolean) =>
  `flex items-center gap-1.5 px-3 py-2.5 rounded-xl border-2 text-xs font-medium transition-all ${
    active ? 'border-[#3E667D] bg-[#3E667D]/5 text-[#3E667D]' : 'border-gray-200 text-gray-600 hover:border-gray-300'
  }`;

const dotClass = (active: boolean) => `w-2 h-2 rounded-full ${active ? 'bg-[#3E667D]' : 'bg-gray-300'}`;

export function EditPaymentModal({ sale, onClose, onConfirm, isPending, hint }: EditPaymentModalProps) {
  const [selected, setSelected] = useState(sale?.paymentMethod ?? 'cash');
  const [reason, setReason] = useState('');
  // Reparto de "Mixto": null hasta que se toca (mientras, sale de los cobros que la venta ya tiene).
  const [draftRows, setDraftRows] = useState<SplitDraftRow[] | null>(null);

  const saleId = sale?.id ?? '';
  const isSplit = selected === MIXED_METHOD;
  // Los cobros de hoy y lo cobrado, para empezar el reparto.
  const info = useSalePaymentPreview(saleId, MIXED_METHOD, !!sale && isSplit);
  const paidTotal = info.data?.paidTotal ?? 0;
  // Un servidor sin "Mixto" no contesta lo cobrado.
  const splitReady = !!info.data && typeof info.data.paidTotal === 'number';
  const rows = useMemo<SplitDraftRow[]>(
    () => draftRows ?? (info.data && splitReady ? initialSplitRows(info.data) : []),
    [draftRows, info.data, splitReady],
  );
  const draft = useMemo(() => splitDraftState(rows, paidTotal), [rows, paidTotal]);
  const sameAsNow = splitReady && draft.complete && sameComposition(draft.parts, info.data?.currentPayments ?? []);
  const changed = !!sale && (isSplit ? splitReady && draft.complete && !sameAsNow : selected !== sale.paymentMethod);
  const preview = useSalePaymentPreview(
    saleId,
    selected,
    changed,
    isSplit && changed ? encodePaymentParts(draft.parts) : undefined,
  );

  if (!sale) return null;

  const data = changed ? preview.data : undefined;
  const fiscal = data?.allowed && data.fiscalAction !== 'none';
  const missing = reasonMissing(reason, data?.reasonMinLength ?? PAYMENT_REASON_MIN);
  const canSave = changed && !isPending && canSavePaymentChange(data, reason);
  const history = preview.data?.history ?? info.data?.history ?? [];

  // Formas de pago de cada renglón: las de siempre y, si la venta trae otra (p. ej. depósito), esa también.
  const partOptions = [
    ...PAYMENT_PART_OPTIONS,
    ...(info.data?.currentPayments ?? [])
      .filter((p) => !PAYMENT_PART_OPTIONS.some((o) => o.value === p.method))
      .map((p) => ({ value: p.method, label: p.label })),
  ].filter((o, i, all) => all.findIndex((x) => x.value === o.value) === i);

  const updateRow = (index: number, change: Partial<SplitDraftRow>) =>
    setDraftRows(rows.map((r, i) => (i === index ? { ...r, ...change } : r)));
  const removeRow = (index: number) => setDraftRows(rows.filter((_, i) => i !== index));
  const addRow = () => setDraftRows([...rows, { method: '', amount: '' }]);
  const filled = splitReady ? fillMissing(rows, paidTotal) : null;

  // Cómo va la captura: lo que falta o sobra se dice siempre, también junto a un renglón mal escrito.
  const balance =
    draft.missing > 0
      ? `Capturado ${moneyMx(draft.captured)} · Faltan ${moneyMx(draft.missing)}`
      : `Capturado ${moneyMx(draft.captured)} · Sobran ${moneyMx(-draft.missing)}`;
  const splitStatus = draft.error
    ? {
        tone: 'text-amber-700',
        text: draft.parts.length > 0 && draft.missing !== 0 ? `${draft.error} ${balance}.` : draft.error,
      }
    : draft.missing > 0
      ? { tone: 'text-amber-700', text: balance }
      : draft.missing < 0
        ? { tone: 'text-red-700', text: balance }
        : sameAsNow
          ? {
              tone: 'text-gray-500',
              text: 'Son los cobros que la venta ya tiene. Cambia una forma de pago o un importe para corregirla.',
            }
          : { tone: 'text-emerald-700', text: `Capturado ${moneyMx(draft.captured)}: cuadra con lo cobrado.` };

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !isPending) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogTitle>Corregir método de pago</DialogTitle>
        <DialogDescription>
          Venta <span className="font-semibold text-[#3E667D]">{sale.saleNumber}</span>
          {hint ? <span className="mt-1 block text-xs text-gray-500">{hint}</span> : null}
        </DialogDescription>

        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Método de pago">
          {PAYMENT_EDIT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected === opt.value}
              onClick={() => setSelected(opt.value)}
              className={optionClass(selected === opt.value)}
            >
              <span className={dotClass(selected === opt.value)} />
              {opt.label}
            </button>
          ))}
          {/* Mixto: varias formas de pago, cada una con su importe */}
          <button
            type="button"
            aria-pressed={isSplit}
            onClick={() => setSelected(MIXED_METHOD)}
            className={`col-span-3 ${optionClass(isSplit)}`}
          >
            <span className={dotClass(isSplit)} />
            Mixto
            <span className="font-normal text-gray-500">· varias formas de pago, cada una con su importe</span>
          </button>
        </div>

        {/* Mixto: el reparto */}
        {isSplit && (
          <div className="space-y-2 rounded-xl border border-gray-200 p-3">
            {info.isError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {apiErrorMessage(info.error, 'No se pudieron cargar los cobros de la venta.')}
              </p>
            ) : !info.data ? (
              <p className="flex items-center gap-2 text-sm text-gray-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando los cobros de la venta…
              </p>
            ) : !splitReady ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                El pago mixto todavía no está disponible en el servidor. Intenta más tarde o avisa a Sistemas.
              </p>
            ) : paidTotal <= 0 ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                Esta venta no tiene importe cobrado: no hay cobro que repartir.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-gray-900">Formas de pago de la venta</span>
                  <span className="text-gray-600">
                    Cobrado: <span className="font-semibold text-gray-900">{moneyMx(paidTotal)}</span>
                  </span>
                </div>
                {rows.map((row, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Select value={row.method} onValueChange={(method) => updateRow(i, { method })}>
                      <SelectTrigger className="h-9 w-auto min-w-0 flex-1" aria-label={`Forma de pago ${i + 1}`}>
                        <SelectValue placeholder="Forma de pago" />
                      </SelectTrigger>
                      <SelectContent>
                        {partOptions.map((o) => (
                          <SelectItem
                            key={o.value}
                            value={o.value}
                            disabled={rows.some((r, j) => j !== i && r.method === o.value)}
                          >
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="relative w-28 shrink-0 sm:w-36">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">
                        $
                      </span>
                      <Input
                        inputMode="decimal"
                        value={row.amount}
                        onChange={(e) => updateRow(i, { amount: e.target.value.slice(0, 15) })}
                        placeholder="0.00"
                        aria-label={`Importe ${i + 1}`}
                        className="h-9 pl-6 text-right"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRow(i)}
                      disabled={rows.length <= 1}
                      aria-label={`Quitar la forma de pago ${i + 1}`}
                      className="rounded p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-red-600 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
                    >
                      <XMarkIcon className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={addRow}
                    disabled={rows.length >= PAYMENT_SPLIT_MAX_PARTS}
                  >
                    <PlusIcon className="mr-1 h-4 w-4" />
                    Agregar forma de pago
                  </Button>
                  {filled && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setDraftRows(filled)}>
                      Poner lo que falta
                    </Button>
                  )}
                </div>
                <p className={`text-xs ${splitStatus.tone}`} role="status">
                  {splitStatus.text}
                </p>
              </>
            )}
          </div>
        )}

        {/* Lo que va a pasar al guardar */}
        {changed && (
          <div className="space-y-2">
            {preview.isFetching && !data ? (
              <p className="flex items-center gap-2 text-sm text-gray-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Revisando el cambio…
              </p>
            ) : preview.isError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {apiErrorMessage(preview.error, 'No se pudo revisar el cambio.')}
              </p>
            ) : data && !data.allowed ? (
              <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
                {data.blockMessage}
              </p>
            ) : data ? (
              <div
                className={`rounded-lg border px-3 py-2 text-sm ${
                  fiscal ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-gray-200 bg-gray-50 text-gray-700'
                }`}
              >
                <p className="mb-1 flex items-center gap-1.5 font-medium">
                  {fiscal ? <ExclamationTriangleIcon className="h-4 w-4" /> : <InformationCircleIcon className="h-4 w-4" />}
                  {fiscal ? 'Esta venta ya está facturada. Al guardar:' : 'Al guardar:'}
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  {data.effects.map((effect, i) => (
                    <li key={i}>{effect}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}

        {/* Motivo */}
        <div className="space-y-1.5">
          <Label htmlFor="payment-change-reason">Motivo del cambio</Label>
          <Textarea
            id="payment-change-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, PAYMENT_REASON_MAX))}
            placeholder="Por ejemplo: la clienta pagó con tarjeta y se capturó en efectivo"
            rows={2}
          />
          <p className="text-xs text-gray-500">
            {missing > 0
              ? `Obligatorio. Faltan ${missing} caracteres.`
              : 'Queda en el historial de la venta y se avisa a Sistemas y Contabilidad.'}
          </p>
        </div>

        <div className="flex gap-3">
          <Button variant="ghost" className="flex-1" onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          <Button
            className="flex-1"
            onClick={() => onConfirm(selected, cleanReason(reason), isSplit ? draft.parts : undefined)}
            disabled={!canSave}
          >
            {isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>

        {history.length > 0 && (
          <div className="border-t border-gray-100 pt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Correcciones anteriores de esta venta
            </p>
            <ul className="space-y-2 text-xs text-gray-600">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="font-medium text-gray-900">{paymentChangeSummary(h)}</span> · {when(h.createdAt)}
                  {h.changedBy ? ` · ${h.changedBy}` : ''}
                  <span className="block text-gray-500">Motivo: {h.reason}</span>
                  {h.fiscalState !== 'not_needed' && (
                    <span className="block text-gray-500">
                      Factura{h.invoiceFolio ? ` ${h.invoiceFolio}` : ''}: {h.fiscalStateLabel.toLowerCase()}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
