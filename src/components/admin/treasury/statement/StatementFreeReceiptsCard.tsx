'use client';

// StatementFreeReceiptsCard — «Recibos libres» del estado de cuenta (Etapa 3, «timbrado libre»,
// 7-dic-2026). Un recibo libre es un recibo de nómina por un importe que Tesorería captura (con el
// ISR calculado por el sistema o capturado a mano) y que puede cubrir comisiones y bonos pendientes
// o adeudos manuales: lo cubierto queda pagado con ese recibo.
//
// Registrar y timbrar son dos pasos distintos: el recibo se registra desde el diálogo «Timbrado
// libre» y se timbra aquí, con un botón explícito por renglón. Nada se timbra solo.

import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowDownTrayIcon, DocumentPlusIcon } from '@heroicons/react/24/outline';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useRevertFreeReceipt, useStampFreeReceipt } from '@/hooks/useDistributorStatement';
import {
  conceptLabel,
  freeReceiptActions,
  freeReceiptAnchorId,
  freeReceiptFilename,
  freeReceiptRowState,
  freeReceiptStatusView,
  isrModeView,
  sortFreeReceipts,
  splitCovers,
  stampOutcome,
  type StatementAbilities,
} from '@/lib/treasury/statement-movements';
import { distributorStatementService } from '@/services/distributor-statement.service';
import type { DistributorStatement, StatementFreeReceipt } from '@/types/distributor-statement';
import { formatDateOnly, formatDateTime, formatMoney } from '../treasury-format';
import { FreeReceiptDialog } from './FreeReceiptDialog';
import { statementWriteError } from './statement-errors';
import { StatementReceiptCell } from './StatementReceiptCell';
import { StatementRevertDialog } from './StatementRevertDialog';

const HEAD = 'text-xs font-semibold uppercase tracking-wider text-muted-foreground';

interface StatementFreeReceiptsCardProps {
  customerId: string;
  statement: DistributorStatement;
  abilities: StatementAbilities;
}

function ReceiptRow({
  receipt,
  abilities,
  customerNumber,
  busy,
  onStamp,
  onRevert,
}: {
  receipt: StatementFreeReceipt;
  abilities: StatementAbilities;
  customerNumber: string;
  busy: boolean;
  onStamp: () => void;
  onRevert: () => void;
}) {
  const [downloading, setDownloading] = useState<'pdf' | 'xml' | null>(null);
  const [allCovers, setAllCovers] = useState(false);
  const covers = splitCovers(receipt.covers, allCovers);
  const state = freeReceiptRowState(receipt);
  const actions = freeReceiptActions(receipt, abilities);
  const reverted = state === 'reverted';
  const struck = reverted ? 'line-through' : '';
  const currency = (receipt.currencyCode || 'MXN').trim().toUpperCase();
  const isr = isrModeView(receipt, (amount) => formatMoney(amount, currency));

  const download = async (ext: 'pdf' | 'xml') => {
    setDownloading(ext);
    try {
      await distributorStatementService.downloadFreeReceipt(receipt.receiptId, ext, freeReceiptFilename(customerNumber, receipt.paidAt, ext));
    } catch (err) {
      toast.error(statementWriteError(err, `No se pudo descargar el ${ext.toUpperCase()}`));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <TableRow
      id={freeReceiptAnchorId(receipt.receiptId)}
      // Destino de las marcas «Cubierto por recibo libre»: recibe el foco (tabIndex -1) y eso lo resalta.
      tabIndex={-1}
      className={`scroll-mt-24 outline-none focus:bg-secondary/40 target:bg-secondary/40 ${reverted ? 'opacity-60' : ''}`}
      data-testid={`statement-free-receipt-${state}`}
    >
      <TableCell className="align-top whitespace-nowrap text-sm">
        <p className={`text-foreground ${struck}`}>{formatDateOnly(receipt.paidAt)}</p>
        {receipt.reference ? <p className={`text-xs text-muted-foreground ${struck}`}>Ref. {receipt.reference}</p> : null}
      </TableCell>
      {/* Anchos mínimos: en pantallas angostas la tabla se desplaza dentro de la tarjeta en vez de apretar el texto. */}
      <TableCell className="min-w-[13rem] align-top whitespace-normal">
        <p className={`font-medium text-foreground ${struck}`}>{receipt.description}</p>
        <p className="text-xs text-muted-foreground">
          {conceptLabel(receipt.concept)} · ampara del {formatDateOnly(receipt.periodStart)} al {formatDateOnly(receipt.periodEnd)}
          {receipt.periodName ? ` · ${receipt.periodName}` : ''}
        </p>
        {receipt.covers.length > 0 ? (
          <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
            {covers.visible.map((cover) => (
              <li key={`${cover.kind}-${cover.id}`}>
                Cubre: {cover.label} · <span className="tabular-nums">{formatMoney(cover.amount, currency)}</span>
              </li>
            ))}
            {covers.foldable ? (
              <li>
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => setAllCovers((v) => !v)} aria-expanded={allCovers}>
                  {allCovers ? 'Ver menos' : `y ${covers.hidden} partidas más`}
                </button>
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">No cubre partidas del sistema.</p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">Motivo: {receipt.notes}</p>
        <p className="text-[11px] text-muted-foreground">
          Registró {receipt.createdByName ?? '—'} · {formatDateTime(receipt.createdAt)}
        </p>
        {reverted ? (
          <p className="mt-1 text-xs text-red-700">
            Revertido el {formatDateTime(receipt.revertedAt)}
            {receipt.revertedByName ? ` por ${receipt.revertedByName}` : ''}
            {receipt.revertReason ? `: ${receipt.revertReason}` : ''}
          </p>
        ) : null}
      </TableCell>
      <TableCell className={`text-right align-top tabular-nums ${struck}`}>{formatMoney(receipt.subtotal, currency)}</TableCell>
      <TableCell className="min-w-[10rem] align-top whitespace-normal">
        <p className={`tabular-nums text-foreground ${struck}`}>− {formatMoney(receipt.isr, currency)}</p>
        <p className="text-xs text-muted-foreground">{isr.label}</p>
        {isr.detail ? <p className="max-w-[16rem] text-xs text-amber-700">{isr.detail}</p> : null}
      </TableCell>
      <TableCell className={`text-right align-top font-semibold tabular-nums ${struck}`}>{formatMoney(receipt.total, currency)}</TableCell>
      <TableCell className="min-w-[9rem] align-top whitespace-normal">
        <StatementReceiptCell view={freeReceiptStatusView(receipt)} />
      </TableCell>
      {/* whitespace-normal: los motivos («no se puede revertir porque…») se parten en renglones en vez de salirse de la tarjeta. */}
      <TableCell className="align-top whitespace-normal">
        <div className="flex min-w-[9rem] flex-col items-end gap-1.5">
          {actions.canStamp ? (
            <Button size="sm" onClick={onStamp} disabled={busy}>
              {actions.stampLabel}
            </Button>
          ) : null}
          {actions.stampBlockedReason ? (
            <p className="max-w-[14rem] text-right text-[11px] text-muted-foreground">{actions.stampBlockedReason}</p>
          ) : null}
          {actions.canDownload ? (
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm" onClick={() => void download('pdf')} disabled={downloading !== null}>
                <ArrowDownTrayIcon className="h-3.5 w-3.5" aria-hidden />
                PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => void download('xml')} disabled={downloading !== null}>
                <ArrowDownTrayIcon className="h-3.5 w-3.5" aria-hidden />
                XML
              </Button>
            </div>
          ) : null}
          {actions.canRevert ? (
            <Button variant="outline" size="sm" onClick={onRevert} disabled={busy}>
              Revertir
            </Button>
          ) : null}
          {actions.revertBlockedReason && abilities.canRevertFreeReceipt ? (
            <p className="max-w-[14rem] text-right text-[11px] text-muted-foreground">{actions.revertBlockedReason}</p>
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
}

export function StatementFreeReceiptsCard({ customerId, statement, abilities }: StatementFreeReceiptsCardProps) {
  const stamp = useStampFreeReceipt(customerId);
  const revert = useRevertFreeReceipt(customerId);
  const [creating, setCreating] = useState(false);
  const [stamping, setStamping] = useState<StatementFreeReceipt | null>(null);
  const [sendEmail, setSendEmail] = useState(false);
  const [stampError, setStampError] = useState<string | null>(null);
  const [reverting, setReverting] = useState<StatementFreeReceipt | null>(null);
  const [revertError, setRevertError] = useState<string | null>(null);

  const receipts = sortFreeReceipts(statement.freeReceipts);
  const customerNumber = statement.customer.customerNumber;
  const busy = stamp.isPending || revert.isPending;

  const confirmStamp = async () => {
    if (!stamping) return;
    try {
      const outcome = stampOutcome(await stamp.mutateAsync({ receiptId: stamping.receiptId, sendEmail }));
      if (outcome.kind === 'rejected') {
        // El servidor contestó pero el SAT (o el proveedor) no lo aceptó: se queda abierto con el motivo.
        setStampError(outcome.message);
        return;
      }
      toast.success(outcome.message);
      setStamping(null);
      setStampError(null);
    } catch (err) {
      setStampError(statementWriteError(err, 'No se pudo timbrar el recibo'));
    }
  };

  const confirmRevert = async (reason: string) => {
    if (!reverting) return;
    try {
      await revert.mutateAsync({ receiptId: reverting.receiptId, reason });
      toast.success('Recibo libre revertido. Lo que cubría volvió a como estaba.');
      setReverting(null);
      setRevertError(null);
    } catch (err) {
      setRevertError(statementWriteError(err, 'No se pudo revertir el recibo libre'));
    }
  };

  return (
    <Card id="recibos-libres" data-testid="statement-free-receipts">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>Recibos libres</CardTitle>
            <CardDescription>
              Recibos de nómina por un importe capturado («timbrado libre»), con el ISR que calcula el sistema o el que realmente se retuvo. Lo que
              un recibo libre cubre queda pagado con ese recibo.
            </CardDescription>
          </div>
          {abilities.canOpenFreeReceipt ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <DocumentPlusIcon className="h-4 w-4" aria-hidden />
              Timbrado libre
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {abilities.notice ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="statement-free-receipts-notice">
            {abilities.notice}
          </p>
        ) : null}
        {abilities.freeReceiptNotice ? (
          <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground" data-testid="statement-free-receipts-off">
            {abilities.freeReceiptNotice} Mientras tanto puedes abrir «Timbrado libre» y ver la vista previa de un recibo, sin registrarlo.
          </p>
        ) : null}

        {receipts.length === 0 ? (
          // Sin la función habilitada la lista llega vacía: no se dice «sin recibos», solo el aviso.
          abilities.migrationPending ? null : (
            <p className="px-1 py-2 text-sm text-muted-foreground">Sin recibos libres.</p>
          )
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={HEAD}>Depósito</TableHead>
                {/* La columna con más texto se lleva el ancho que sobra. */}
                <TableHead className={`${HEAD} w-[40%]`}>Recibo</TableHead>
                <TableHead className={`${HEAD} text-right`}>Subtotal</TableHead>
                <TableHead className={HEAD}>ISR</TableHead>
                <TableHead className={`${HEAD} text-right`}>Neto</TableHead>
                <TableHead className={HEAD}>Estatus</TableHead>
                <TableHead className={HEAD}>
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.map((receipt) => (
                <ReceiptRow
                  key={receipt.receiptId}
                  receipt={receipt}
                  abilities={abilities}
                  customerNumber={customerNumber}
                  busy={busy}
                  onStamp={() => {
                    setStampError(null);
                    setSendEmail(false);
                    setStamping(receipt);
                  }}
                  onRevert={() => {
                    setRevertError(null);
                    setReverting(receipt);
                  }}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={creating} onOpenChange={(open) => (!open ? setCreating(false) : undefined)}>
        {/* Un clic fuera no cierra: es un formulario largo y se perdería lo capturado. */}
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl" onInteractOutside={(e) => e.preventDefault()}>
          {creating ? <FreeReceiptDialog customerId={customerId} statement={statement} abilities={abilities} onDone={() => setCreating(false)} /> : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={stamping !== null}
        onOpenChange={(open) => {
          if (!open) {
            setStamping(null);
            setStampError(null);
          }
        }}
        title="Timbrar recibo libre"
        description="Se emite el recibo de nómina ante el SAT con estos importes. Un recibo timbrado no se corrige: se cancela en Facturación y se vuelve a timbrar."
        confirmLabel="Timbrar recibo"
        isPending={stamp.isPending}
        onConfirm={confirmStamp}
      >
        {stamping ? (
          <div className="space-y-3 text-sm">
            <dl className="divide-y divide-border rounded-md border border-border px-3">
              <div className="flex justify-between gap-4 py-1.5">
                <dt className="text-muted-foreground">Percepción</dt>
                <dd className="text-right font-medium text-foreground">{stamping.description}</dd>
              </div>
              <div className="flex justify-between gap-4 py-1.5">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums font-medium text-foreground">{formatMoney(stamping.subtotal, stamping.currencyCode)}</dd>
              </div>
              <div className="flex justify-between gap-4 py-1.5">
                <dt className="text-muted-foreground">ISR retenido</dt>
                <dd className="tabular-nums font-medium text-foreground">− {formatMoney(stamping.isr, stamping.currencyCode)}</dd>
              </div>
              <div className="flex justify-between gap-4 py-1.5">
                <dt className="text-muted-foreground">Neto depositado el {formatDateOnly(stamping.paidAt)}</dt>
                <dd className="tabular-nums text-base font-bold text-primary">{formatMoney(stamping.total, stamping.currencyCode)}</dd>
              </div>
            </dl>
            <div className="flex items-start gap-2">
              <Checkbox
                id="statement-free-receipt-email"
                className="mt-0.5"
                checked={sendEmail}
                onCheckedChange={(value) => setSendEmail(value === true)}
                disabled={stamp.isPending}
              />
              <div className="space-y-0.5">
                <Label htmlFor="statement-free-receipt-email" className="text-sm font-normal leading-snug">
                  Enviar el recibo por correo al distribuidor
                </Label>
                <p className="text-xs text-muted-foreground">Sin marcar, solo se timbra; el PDF y el XML se descargan desde esta lista.</p>
              </div>
            </div>
            {stampError ? (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {stampError}
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>

      <StatementRevertDialog
        key={reverting?.receiptId ?? 'sin-recibo'}
        open={reverting !== null}
        title="Revertir recibo libre"
        description={
          reverting
            ? `Recibo de ${formatMoney(reverting.total, reverting.currencyCode)} netos del ${formatDateOnly(reverting.paidAt)}. ${
                reverting.covers.length > 0 ? 'Lo que cubría vuelve a quedar pendiente (o como estaba antes).' : 'Deja de contar como pagado.'
              } Queda en la lista como revertido.`
            : ''
        }
        confirmLabel="Revertir recibo libre"
        isPending={revert.isPending}
        error={revertError}
        onClose={() => {
          setReverting(null);
          setRevertError(null);
        }}
        onConfirm={confirmRevert}
      />
    </Card>
  );
}

export default StatementFreeReceiptsCard;
