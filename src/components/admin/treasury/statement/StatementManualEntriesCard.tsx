'use client';

// StatementManualEntriesCard — «Movimientos manuales» del estado de cuenta (Etapa 2, 7-dic-2026).
// Lo que Tesorería captura a mano para poner al día cuentas que el sistema no tiene: adeudo
// anterior, pago hecho por fuera, ajuste a favor o en contra. Cada movimiento lleva motivo, fecha y
// quién lo capturó; no se edita: se revierte (con motivo) y se captura de nuevo. Los totales de
// arriba ya los incluyen (los calcula el servidor).

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { usePeriodsForSelector } from '@/hooks/useDistributorPeriodStats';
import { useCreateStatementEntry, useRevertStatementEntry } from '@/hooks/useDistributorStatement';
import {
  CONCEPT_ORDER,
  EMPTY_ENTRY_DRAFT,
  ENTRY_TYPE_HINTS,
  ENTRY_TYPE_LABELS,
  ENTRY_TYPE_ORDER,
  STATEMENT_NOTES_MAX,
  STATEMENT_REFERENCE_MAX,
  conceptLabel,
  entryAmountView,
  entryCanRevert,
  entryDraftErrors,
  entryEffectText,
  entryInputFromDraft,
  entryState,
  entryTypeLabel,
  hasDraftErrors,
  type EntryDraft,
  type StatementAbilities,
} from '@/lib/treasury/statement-movements';
import type { DistributorStatement, StatementConcept, StatementEntryType, StatementManualEntry } from '@/types/distributor-statement';
import { formatDateOnly, formatDateTime, formatMoney, todayCdmx } from '../treasury-format';
import { statementWriteError } from './statement-errors';
import { StatementFreeReceiptMark } from './StatementFreeReceiptMark';
import { StatementRevertDialog } from './StatementRevertDialog';

const HEAD = 'text-xs font-semibold uppercase tracking-wider text-muted-foreground';
const NO_PERIOD = 'sin-periodo';

interface StatementManualEntriesCardProps {
  customerId: string;
  statement: DistributorStatement;
  abilities: StatementAbilities;
}

function EntryForm({ customerId, currencyCode, onDone }: { customerId: string; currencyCode: string; onDone: () => void }) {
  const create = useCreateStatementEntry(customerId);
  const { data: periods = [] } = usePeriodsForSelector();
  const [draft, setDraft] = useState<EntryDraft>(EMPTY_ENTRY_DRAFT);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const today = todayCdmx();
  const errors = entryDraftErrors(draft, { today });
  const busy = create.isPending;
  const set = <K extends keyof EntryDraft>(key: K, value: EntryDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setServerError(null);
  };

  const submit = async () => {
    setTouched(true);
    if (hasDraftErrors(errors) || busy) return;
    try {
      const saved = await create.mutateAsync(entryInputFromDraft(draft));
      toast.success(`Movimiento guardado: ${entryTypeLabel(saved.entryType)} por ${formatMoney(saved.amount, saved.currencyCode)}.`);
      onDone();
    } catch (err) {
      setServerError(statementWriteError(err, 'No se pudo guardar el movimiento'));
    }
  };

  return (
    <form
      className="space-y-4"
      // Sin la validación del navegador: lo que falta se dice en español junto a cada campo.
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      data-testid="statement-entry-form"
    >
      <DialogHeader>
        <DialogTitle>Agregar movimiento</DialogTitle>
        <DialogDescription>
          Para lo que el sistema no tiene registrado de este distribuidor. Queda con tu nombre, la fecha y el motivo; no se edita: si hay un error
          se revierte y se captura de nuevo.
        </DialogDescription>
      </DialogHeader>

      <fieldset className="space-y-2" disabled={busy}>
        <legend className="text-sm font-medium text-foreground">¿Qué movimiento es?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ENTRY_TYPE_ORDER.map((type) => {
            const selected = draft.entryType === type;
            return (
              <label
                key={type}
                className={`flex cursor-pointer gap-2 rounded-md border px-3 py-2 text-sm ${
                  selected ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50'
                }`}
              >
                <input
                  type="radio"
                  name="statement-entry-type"
                  className="mt-1 accent-primary"
                  checked={selected}
                  onChange={() => set('entryType', type as StatementEntryType)}
                />
                <span>
                  <span className="font-medium text-foreground">{ENTRY_TYPE_LABELS[type]}</span>
                  <span className="block text-xs text-muted-foreground">{ENTRY_TYPE_HINTS[type]}</span>
                </span>
              </label>
            );
          })}
        </div>
        {touched && errors.entryType ? <p className="text-xs text-destructive">{errors.entryType}</p> : null}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="statement-entry-concept">¿De qué es?</Label>
          <Select value={draft.concept || undefined} onValueChange={(value) => set('concept', value as StatementConcept)} disabled={busy}>
            <SelectTrigger id="statement-entry-concept" className="w-full" aria-invalid={touched && !!errors.concept}>
              <SelectValue placeholder="Elige el concepto" />
            </SelectTrigger>
            <SelectContent>
              {CONCEPT_ORDER.map((concept) => (
                <SelectItem key={concept} value={concept}>
                  {conceptLabel(concept)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {touched && errors.concept ? <p className="text-xs text-destructive">{errors.concept}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="statement-entry-period">Periodo (opcional)</Label>
          <Select value={draft.periodId || NO_PERIOD} onValueChange={(value) => set('periodId', value === NO_PERIOD ? '' : value)} disabled={busy}>
            <SelectTrigger id="statement-entry-period" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_PERIOD}>Sin periodo</SelectItem>
              {periods.map((period) => (
                <SelectItem key={period.id} value={period.id}>
                  {period.name ?? period.code ?? period.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="statement-entry-date">Fecha</Label>
          <Input
            id="statement-entry-date"
            type="date"
            max={today}
            value={draft.entryDate}
            onChange={(e) => set('entryDate', e.target.value)}
            disabled={busy}
            aria-invalid={touched && !!errors.entryDate}
          />
          {touched && errors.entryDate ? <p className="text-xs text-destructive">{errors.entryDate}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="statement-entry-amount">Importe neto ({currencyCode})</Label>
          <Input
            id="statement-entry-amount"
            inputMode="decimal"
            autoComplete="off"
            value={draft.amount}
            onChange={(e) => set('amount', e.target.value)}
            disabled={busy}
            placeholder="0.00"
            aria-invalid={touched && !!errors.amount}
            className="font-mono"
          />
          {touched && errors.amount ? <p className="text-xs text-destructive">{errors.amount}</p> : null}
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="statement-entry-reference">Referencia (opcional)</Label>
          <Input
            id="statement-entry-reference"
            value={draft.reference}
            onChange={(e) => set('reference', e.target.value)}
            disabled={busy}
            maxLength={STATEMENT_REFERENCE_MAX}
            placeholder="Transferencia, folio, cheque…"
            aria-invalid={touched && !!errors.reference}
          />
          {touched && errors.reference ? <p className="text-xs text-destructive">{errors.reference}</p> : null}
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="statement-entry-notes">Motivo</Label>
          <Textarea
            id="statement-entry-notes"
            value={draft.notes}
            onChange={(e) => set('notes', e.target.value)}
            disabled={busy}
            maxLength={STATEMENT_NOTES_MAX}
            rows={3}
            placeholder="Ej. comisión de julio que quedó pendiente por falta de datos fiscales"
            aria-invalid={touched && !!errors.notes}
          />
          {touched && errors.notes ? <p className="text-xs text-destructive">{errors.notes}</p> : null}
        </div>
      </div>

      {serverError ? (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {serverError}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
          Guardar movimiento
        </Button>
      </DialogFooter>
    </form>
  );
}

function EntryRow({ entry, canRevert, onRevert }: { entry: StatementManualEntry; canRevert: boolean; onRevert: () => void }) {
  const state = entryState(entry);
  const amount = entryAmountView(entry.entryType);
  const effect = entryEffectText(entry);
  const reverted = state === 'reverted';
  const struck = reverted ? 'line-through' : '';
  return (
    <TableRow className={reverted ? 'opacity-60' : undefined} data-testid={`statement-entry-${state}`}>
      <TableCell className={`align-top whitespace-nowrap text-sm ${struck}`}>{formatDateOnly(entry.entryDate)}</TableCell>
      {/* Anchos mínimos: en pantallas angostas la tabla se desplaza dentro de la tarjeta en vez de apretar el texto. */}
      <TableCell className="min-w-[10rem] align-top whitespace-normal">
        <p className={`font-medium text-foreground ${struck}`}>{entryTypeLabel(entry.entryType)}</p>
        <p className={`text-xs text-muted-foreground ${struck}`}>
          {conceptLabel(entry.concept)}
          {entry.periodName ? ` · ${entry.periodName}` : ''}
        </p>
        {state === 'covered' && entry.freeReceiptId ? <StatementFreeReceiptMark receiptId={entry.freeReceiptId} className="mt-1" /> : null}
      </TableCell>
      <TableCell className="text-right align-top">
        <p className={`font-semibold tabular-nums ${struck} ${amount.tone === 'up' ? 'text-amber-700' : 'text-green-700'}`}>
          {amount.sign} {formatMoney(entry.amount, entry.currencyCode)}
        </p>
        {effect ? <p className="text-[11px] text-muted-foreground">{effect}</p> : null}
      </TableCell>
      <TableCell className="min-w-[14rem] align-top whitespace-normal text-sm">
        <p className={`text-foreground ${struck}`}>{entry.notes}</p>
        {entry.reference ? <p className={`text-xs text-muted-foreground ${struck}`}>Ref. {entry.reference}</p> : null}
        {reverted ? (
          <p className="mt-1 text-xs text-red-700">
            Revertido el {formatDateTime(entry.revertedAt)}
            {entry.revertedByName ? ` por ${entry.revertedByName}` : ''}
            {entry.revertReason ? `: ${entry.revertReason}` : ''}
          </p>
        ) : null}
      </TableCell>
      <TableCell className="min-w-[8rem] align-top whitespace-normal text-xs text-muted-foreground">
        <p>{entry.createdByName ?? '—'}</p>
        <p>{formatDateTime(entry.createdAt)}</p>
      </TableCell>
      <TableCell className="align-top text-right">
        {canRevert ? (
          <Button variant="outline" size="sm" onClick={onRevert}>
            Revertir
          </Button>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

export function StatementManualEntriesCard({ customerId, statement, abilities }: StatementManualEntriesCardProps) {
  const revert = useRevertStatementEntry(customerId);
  const [adding, setAdding] = useState(false);
  const [reverting, setReverting] = useState<StatementManualEntry | null>(null);
  const [revertError, setRevertError] = useState<string | null>(null);
  const entries = statement.manualEntries ?? [];
  const currencyCode = (statement.customer.currencyCode || 'MXN').trim().toUpperCase();

  const confirmRevert = async (reason: string) => {
    if (!reverting) return;
    try {
      await revert.mutateAsync({ entryId: reverting.entryId, reason });
      toast.success('Movimiento revertido. Los totales ya no lo cuentan.');
      setReverting(null);
      setRevertError(null);
    } catch (err) {
      setRevertError(statementWriteError(err, 'No se pudo revertir el movimiento'));
    }
  };

  return (
    <Card id="movimientos-manuales" data-testid="statement-entries">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>Movimientos manuales</CardTitle>
            <CardDescription>
              Lo que Tesorería captura a mano para poner al día la cuenta: adeudos de meses anteriores, pagos hechos por fuera y ajustes. Ya
              cuentan en los totales de arriba.
            </CardDescription>
          </div>
          {abilities.canWriteEntries ? (
            <Button size="sm" onClick={() => setAdding(true)}>
              <PlusIcon className="h-4 w-4" aria-hidden />
              Agregar movimiento
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {abilities.notice ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="statement-entries-notice">
            {abilities.notice}
          </p>
        ) : null}

        {entries.length === 0 ? (
          // Sin la función habilitada la lista llega vacía: no se dice «sin movimientos», solo el aviso.
          abilities.migrationPending ? null : (
            <p className="px-1 py-2 text-sm text-muted-foreground">Sin movimientos manuales.</p>
          )
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={HEAD}>Fecha</TableHead>
                <TableHead className={HEAD}>Movimiento</TableHead>
                <TableHead className={`${HEAD} text-right`}>Importe</TableHead>
                <TableHead className={HEAD}>Motivo</TableHead>
                <TableHead className={HEAD}>Capturó</TableHead>
                <TableHead className={HEAD}>
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <EntryRow
                  key={entry.entryId}
                  entry={entry}
                  canRevert={entryCanRevert(entry, abilities)}
                  onRevert={() => {
                    setRevertError(null);
                    setReverting(entry);
                  }}
                />
              ))}
            </TableBody>
          </Table>
        )}

        {abilities.canWriteEntries ? (
          <p className="text-xs text-muted-foreground" data-testid="statement-entries-hint">
            Para pagar algo que ya aparece arriba (una comisión o un bono de inscripción), regístralo en Tesorería con el enlace de ese renglón:
            un «pago hecho por fuera» capturado aquí no lo marca como pagado.
          </p>
        ) : null}
      </CardContent>

      <Dialog open={adding} onOpenChange={(open) => (!open ? setAdding(false) : undefined)}>
        {/* Un clic fuera no cierra: se perdería lo capturado. */}
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl" onInteractOutside={(e) => e.preventDefault()}>
          {adding ? <EntryForm customerId={customerId} currencyCode={currencyCode} onDone={() => setAdding(false)} /> : null}
        </DialogContent>
      </Dialog>

      <StatementRevertDialog
        key={reverting?.entryId ?? 'sin-movimiento'}
        open={reverting !== null}
        title="Revertir movimiento"
        description={
          reverting
            ? `${entryTypeLabel(reverting.entryType)} de ${formatMoney(reverting.amount, reverting.currencyCode)} del ${formatDateOnly(reverting.entryDate)}. Deja de contar en los totales y queda en la lista como revertido.`
            : ''
        }
        confirmLabel="Revertir movimiento"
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

export default StatementManualEntriesCard;
