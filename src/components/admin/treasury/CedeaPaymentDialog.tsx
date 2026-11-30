'use client';

// CedeaPaymentDialog — Tesorería registra el depósito del bono de una CEDEA para
// poder timbrar su recibo de nómina (30-nov-2026). Se captura lo que se
// DEPOSITÓ (antes de ISR) y la fecha; el servidor calcula el ISR de la tarifa y
// el neto, que deben coincidir con el archivo de Tesorería. El importe no se
// precarga: octubre 2026 se pagó con cifras distintas a las que el sistema
// calcula hoy, y el recibo tiene que salir por lo depositado.
//
// Dos pasos en el mismo diálogo: «Calcular ISR y neto» (vista previa, no
// escribe nada) y «Registrar pago». Si cambia el importe o la fecha, la vista
// previa deja de valer y hay que volver a calcular.

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePreviewCedeaPayment, useRegisterCedeaPayment } from '@/hooks/useCedea';
import {
  cedeaDraftKey,
  cedeaPaymentDraftErrors,
  parseCedeaAmount,
  type CedeaPaymentDraft,
} from '@/lib/treasury/cedea-receipts';
import type { CedeaBranchEarnings, CedeaPaymentResult, CedeaPeriod } from '@/types/cedea';
import { treasuryErrorMessage } from './treasury-error';
import { formatDateOnly, formatMoney, todayCdmx } from './treasury-format';

interface CedeaPaymentDialogProps {
  branch: CedeaBranchEarnings;
  period: CedeaPeriod;
  onDone: () => void;
}

function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`tabular-nums ${strong ? 'text-base font-bold text-primary' : 'font-medium text-foreground'}`}>{value}</dd>
    </div>
  );
}

export function CedeaPaymentDialog({ branch, period, onDone }: CedeaPaymentDialogProps) {
  const preview = usePreviewCedeaPayment();
  const register = useRegisterCedeaPayment();
  const [draft, setDraft] = useState<CedeaPaymentDraft>({ amount: '', paidAt: '', reference: '' });
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<{ key: string; data: CedeaPaymentResult } | null>(null);

  const today = todayCdmx();
  const errors = cedeaPaymentDraftErrors(draft, {
    today,
    periodEndDate: period.endDate,
    periodName: period.name,
  });
  const hasErrors = !!errors.amount || !!errors.paidAt;
  const key = cedeaDraftKey(draft);
  // La vista previa solo vale para el importe y la fecha con que se pidió.
  const current = result && result.key === key ? result.data : null;
  const busy = preview.isPending || register.isPending;
  const withOnline = branch.onlineOrdersCount > 0 ? (branch.net + branch.onlineOrdersNet) * branch.commissionRate : null;

  const input = () => ({
    periodNumber: period.periodNumber,
    branchId: branch.branchId,
    subtotal: parseCedeaAmount(draft.amount) ?? 0,
    paidAt: draft.paidAt,
    ...(draft.reference.trim() ? { reference: draft.reference.trim() } : {}),
  });

  const calculate = async () => {
    setTouched(true);
    if (hasErrors || busy) return;
    try {
      const data = await preview.mutateAsync(input());
      setResult({ key, data });
    } catch (err) {
      setResult(null);
      toast.error(treasuryErrorMessage(err, 'No se pudo calcular el ISR'));
    }
  };

  const submit = async () => {
    if (!current || current.status !== 'ok' || busy) return;
    try {
      const saved = await register.mutateAsync(input());
      toast.success(
        `Pago del bono CEDEA ${branch.code} registrado: ${formatMoney(saved.total, 'MXN')} netos. Ya puedes timbrar su recibo.`,
      );
      onDone();
    } catch (err) {
      toast.error(treasuryErrorMessage(err, 'No se pudo registrar el pago'));
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void (current?.status === 'ok' ? submit() : calculate());
      }}
    >
      <DialogHeader>
        <DialogTitle>
          Registrar pago · CEDEA {branch.code} {branch.name}
        </DialogTitle>
        <DialogDescription>
          Bono de {period.name} depositado al dueño
          {branch.contract?.customerNumber ? ` (#${branch.contract.customerNumber})` : ''}. Captura lo que se depositó: con
          eso sale el recibo de nómina.
        </DialogDescription>
      </DialogHeader>

      <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        El sistema calcula hoy un bono de{' '}
        <strong className="text-foreground">{formatMoney(branch.estimatedEarnings, 'MXN')}</strong>
        {withOnline !== null ? <> ({formatMoney(withOnline, 'MXN')} contando los pedidos en línea)</> : null}. Si se
        depositó otra cantidad, captura la que se depositó.
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cedea-pay-amount">Bono depositado (antes de ISR)</Label>
          <Input
            id="cedea-pay-amount"
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            value={draft.amount}
            onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
            disabled={busy}
            placeholder="0.00"
            aria-invalid={touched && !!errors.amount}
            className="font-mono"
          />
          {touched && errors.amount ? <p className="text-xs text-destructive">{errors.amount}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cedea-pay-date">Fecha del depósito</Label>
          <Input
            id="cedea-pay-date"
            type="date"
            max={today}
            value={draft.paidAt}
            onChange={(e) => setDraft((d) => ({ ...d, paidAt: e.target.value }))}
            disabled={busy}
            aria-invalid={touched && !!errors.paidAt}
          />
          {touched && errors.paidAt ? <p className="text-xs text-destructive">{errors.paidAt}</p> : null}
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cedea-pay-reference">Referencia (opcional)</Label>
          <Input
            id="cedea-pay-reference"
            value={draft.reference}
            onChange={(e) => setDraft((d) => ({ ...d, reference: e.target.value }))}
            disabled={busy}
            maxLength={100}
            placeholder="CEDEA OCTUBRE"
          />
        </div>
      </div>

      {current ? (
        current.status === 'ok' ? (
          <div className="rounded-md border border-border p-3">
            <dl className="divide-y divide-border">
              <Fact label="Bono depositado" value={formatMoney(current.subtotal, 'MXN')} />
              <Fact label="ISR retenido (tarifa mensual)" value={`− ${formatMoney(current.isr, 'MXN')}`} />
              <Fact label="Neto depositado" value={formatMoney(current.total, 'MXN')} strong />
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">
              Pagado el {formatDateOnly(draft.paidAt)}. El neto debe ser lo que recibió el dueño; si no coincide con tu
              archivo, no lo registres y avisa a Sistemas.
            </p>
            {Math.abs(current.difference) >= 0.01 ? (
              <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
                El sistema calcula hoy {formatMoney(current.calculatedSubtotal, 'MXN')}: vas a registrar{' '}
                {formatMoney(Math.abs(current.difference), 'MXN')} {current.difference < 0 ? 'menos' : 'más'}. El recibo
                sale por lo que registres.
              </p>
            ) : null}
          </div>
        ) : (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {current.message ?? 'Este pago no se puede registrar.'}
          </p>
        )
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={busy}>
          Cancelar
        </Button>
        {current?.status === 'ok' ? (
          <Button type="submit" disabled={busy}>
            {register.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            Registrar pago
          </Button>
        ) : (
          <Button type="submit" disabled={busy}>
            {preview.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            Calcular ISR y neto
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

export default CedeaPaymentDialog;
