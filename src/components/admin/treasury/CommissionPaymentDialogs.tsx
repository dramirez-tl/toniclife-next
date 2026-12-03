'use client';

// CommissionPaymentDialogs — registrar UNO por uno el depósito de una comisión
// y quitar un pago registrado por error (Tesorería › Comisiones › Pagos y
// recibos de nómina). Sistemas (Diego, 3-dic-2026): "el proceso de pagos de
// comisiones, tanto de forma individual uno por uno como de forma masiva".
//
// Tesorería deposita con su banco; aquí solo se anota CUÁNDO se depositó. Los
// importes no se capturan: el servidor guarda los que calculó el sistema.
// Registrar no timbra nada ni le avisa al distribuidor; sin pago registrado no
// hay recibo que timbrar. La carga masiva vive en ImportCommissionPaymentsDialog.

import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useRegisterCommissionPayments, useRevertCommissionPayment } from '@/hooks/useCommissionReceipts';
import { apiErrorMessage } from '@/lib/api-error';
import { minPaidAt, paidAtProblem, registerNotice, revertReasonOk } from '@/lib/treasury/commission-payments';
import type { CommissionReceiptPeriod, CommissionReceiptRow } from '@/types/commission-receipts';
import { formatDateOnly, formatMoney, todayCdmx } from './treasury-format';

const money = (n: number) => formatMoney(n, 'MXN');
const who = (row: CommissionReceiptRow) => `#${row.customerNumber ?? '—'} ${row.customerName}`.trim();

// ──────────────────────────────────────────────────────────────────────────
// Registrar el pago de UNA comisión
// ──────────────────────────────────────────────────────────────────────────

interface RegisterProps {
  /** Renglón sin pago registrado; null = cerrado. */
  row: CommissionReceiptRow | null;
  period: CommissionReceiptPeriod | undefined;
  onClose: () => void;
}

export function RegisterCommissionPaymentDialog({ row, period, onClose }: RegisterProps) {
  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">{row && period && <RegisterBody key={row.commissionId} row={row} period={period} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function RegisterBody({ row, period, onClose }: { row: CommissionReceiptRow; period: CommissionReceiptPeriod; onClose: () => void }) {
  const mutation = useRegisterCommissionPayments(period.periodNumber);
  const today = todayCdmx();
  const [paidAt, setPaidAt] = useState(today);
  const [reference, setReference] = useState('');
  const dateId = useId();
  const referenceId = useId();
  const problem = paidAtProblem(paidAt, { periodEndDate: period.endDate, periodName: period.name, today });
  const pending = mutation.isPending;

  const submit = async () => {
    if (problem || !row.customerNumber) return;
    try {
      const result = await mutation.mutateAsync({
        items: [{ customerNumber: row.customerNumber, paidAt, ...(reference.trim() ? { reference: reference.trim() } : {}) }],
        apply: true,
      });
      const notice = registerNotice(who(row), result);
      if (notice.tone === 'success') toast.success(notice.text);
      else if (notice.tone === 'info') toast.info(notice.text);
      else toast.error(notice.text, { duration: 10000 });
      if (notice.tone !== 'error') onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err, `No se pudo registrar el pago de ${who(row)}.`), { duration: 10000 });
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Registrar el pago de la comisión</DialogTitle>
        <DialogDescription>
          {who(row)} · comisión de {period.name}
        </DialogDescription>
      </DialogHeader>

      <dl className="divide-y divide-border rounded-lg border border-border px-3 text-sm">
        <div className="flex justify-between py-2">
          <dt className="text-muted-foreground">Comisión</dt>
          <dd className="font-medium tabular-nums">{money(row.subtotal)}</dd>
        </div>
        <div className="flex justify-between py-2">
          <dt className="text-muted-foreground">ISR retenido</dt>
          <dd className="font-medium tabular-nums">{money(row.isr)}</dd>
        </div>
        <div className="flex justify-between py-2">
          <dt className="text-muted-foreground">Neto que se depositó</dt>
          <dd className="font-semibold tabular-nums">{money(row.total)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        Son los importes que calculó el sistema: aquí no se capturan. Si depositaste otra cantidad, no registres el pago y avisa a Sistemas.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={dateId}>Fecha del depósito</Label>
          <Input
            id={dateId}
            type="date"
            value={paidAt}
            min={minPaidAt(period.endDate)}
            max={today}
            onChange={(e) => setPaidAt(e.target.value)}
            disabled={pending}
            aria-invalid={!!problem}
          />
          {problem && <p className="text-xs text-destructive">{problem}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={referenceId}>Referencia (opcional)</Label>
          <Input
            id={referenceId}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            maxLength={100}
            placeholder="Clave de rastreo o lote del banco"
            disabled={pending}
          />
        </div>
      </div>

      <p className="text-sm text-muted-foreground">Registrar el pago no timbra nada ni le avisa al distribuidor. Después podrás timbrar su recibo de nómina.</p>

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={() => void submit()} disabled={pending || !!problem || !row.customerNumber}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          Registrar pago
        </Button>
      </DialogFooter>
    </>
  );
}

// ──────────────────────────────────────────────────────────────────────────
// Quitar un pago registrado por error
// ──────────────────────────────────────────────────────────────────────────

interface RevertProps {
  /** Renglón con pago registrado y sin recibo vigente; null = cerrado. */
  row: CommissionReceiptRow | null;
  onClose: () => void;
}

export function RevertCommissionPaymentDialog({ row, onClose }: RevertProps) {
  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">{row?.payment && <RevertBody key={row.payment.id} row={row} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function RevertBody({ row, onClose }: { row: CommissionReceiptRow; onClose: () => void }) {
  const mutation = useRevertCommissionPayment();
  const [reason, setReason] = useState('');
  const reasonId = useId();
  const pending = mutation.isPending;
  const payment = row.payment;

  const submit = async () => {
    if (!payment || !revertReasonOk(reason)) return;
    try {
      await mutation.mutateAsync({ paymentId: payment.id, reason: reason.trim() });
      toast.success(`Se quitó el pago registrado de ${who(row)}. Quedó como «Sin pago registrado».`);
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err, `No se pudo quitar el pago de ${who(row)}.`), { duration: 10000 });
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Quitar el pago registrado</DialogTitle>
        <DialogDescription>
          {who(row)}
          {payment ? ` · pago del ${formatDateOnly(payment.paidAt)} por ${money(payment.total)}` : ''}
        </DialogDescription>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">
        Úsalo solo si el pago se registró por error (otra fecha u otro distribuidor). La comisión vuelve a «Sin pago registrado» y la puedes registrar de nuevo. No
        cambia nada en el banco.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor={reasonId}>Motivo</Label>
        <Textarea
          id={reasonId}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="Ej.: se registró con la fecha de otro depósito"
          disabled={pending}
        />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Volver
        </Button>
        <Button variant="destructive" onClick={() => void submit()} disabled={pending || !revertReasonOk(reason)}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          Quitar pago
        </Button>
      </DialogFooter>
    </>
  );
}
