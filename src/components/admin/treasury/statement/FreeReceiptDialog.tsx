'use client';

// FreeReceiptDialog — «Timbrado libre» (Etapa 3, 7-dic-2026): Tesorería captura un recibo de nómina
// por el importe que realmente depositó, en dos pasos dentro del mismo diálogo:
//   1. Captura: qué cubre (nada, comisiones y bonos pendientes, o adeudos manuales), concepto, texto
//      de la percepción, fechas, depósito, subtotal e ISR («lo calcula el sistema» o «lo capturo yo»).
//      Ahí mismo se ve el «Cálculo del recibo»: el ISR, el total y, en texto, cómo salieron (renglón
//      de la tarifa, cuota fija, excedente y tasa), pedido al servidor conforme cambia el subtotal.
//   2. Vista previa del servidor (no escribe): ISR de la tarifa, ISR del recibo, diferencia, neto,
//      datos del recibo de nómina, qué quedará marcado como pagado, errores y avisos. Desde ahí se
//      registra. TIMBRAR es otro paso, explícito, en la lista de recibos libres.
//
// El navegador no calcula el ISR (lo da el servidor): solo suma los subtotales de lo elegido para
// pre-llenar el formulario y resta el ISR para enseñar el total. Si cambia cualquier dato, la vista
// previa deja de valer y hay que pedirla otra vez.

import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { usePeriodsForSelector } from '@/hooks/useDistributorPeriodStats';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useCreateFreeReceipt, useFreeReceiptIsrCalculation, usePreviewFreeReceipt } from '@/hooks/useDistributorStatement';
import { kitBonusGroupTitle } from '@/lib/treasury/distributor-statement';
import {
  CONCEPT_ORDER,
  EMPTY_COVER_SELECTION,
  EMPTY_FREE_RECEIPT_DRAFT,
  FREE_RECEIPT_DESCRIPTION_MAX,
  NO_MANUAL_FIELDS,
  STATEMENT_NOTES_MAX,
  STATEMENT_REFERENCE_MAX,
  capturedIsrComparison,
  conceptLabel,
  coverableCommissions,
  coverableDebts,
  coverableKitGroups,
  draftSubtotal,
  freeReceiptDraftErrors,
  freeReceiptDraftKey,
  freeReceiptInputFromDraft,
  hasDraftErrors,
  isrCalculationLines,
  isrModeView,
  parseMoneyInputAllowZero,
  periodOptions,
  previewBlockReason,
  previewPayrollNote,
  proposeFreeReceiptDraft,
  receiptMath,
  receiptTotalLine,
  selectionDebtTotal,
  selectionSubtotal,
  type CoverMode,
  type CoverSelection,
  type FreeReceiptDraft,
  type FreeReceiptManualFields,
  type StatementAbilities,
} from '@/lib/treasury/statement-movements';
import type { DistributorStatement, FreeReceiptPreview, StatementConcept, StatementKitBonusGroup } from '@/types/distributor-statement';
import { formatDateOnly, formatInt, formatMoney, todayCdmx } from '../treasury-format';
import { statementErrorIssues, statementWriteError } from './statement-errors';

const NO_PERIOD = 'sin-periodo';
const MXN = 'MXN';

interface FormState {
  draft: FreeReceiptDraft;
  selection: CoverSelection;
  manual: FreeReceiptManualFields;
}

interface FreeReceiptDialogProps {
  customerId: string;
  statement: DistributorStatement;
  abilities: StatementAbilities;
  onDone: () => void;
}

function Fact({ label, value, strong, hint }: { label: string; value: ReactNode; strong?: boolean; hint?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`text-right tabular-nums ${strong ? 'text-base font-bold text-primary' : 'font-medium text-foreground'}`}>
        {value}
        {hint ? <span className="block text-xs font-normal text-amber-700">{hint}</span> : null}
      </dd>
    </div>
  );
}

function groupLabel(group: StatementKitBonusGroup): string {
  const title = kitBonusGroupTitle(group);
  if (title.kind === 'week') return `semana del ${formatDateOnly(title.from)} al ${formatDateOnly(title.to)}`;
  if (title.kind === 'purchases') return `compras del ${formatDateOnly(title.from)} al ${formatDateOnly(title.to)}`;
  return 'sin fecha';
}

const toggle = (list: string[], id: string, on: boolean): string[] => (on ? Array.from(new Set([...list, id])) : list.filter((x) => x !== id));

export function FreeReceiptDialog({ customerId, statement, abilities, onDone }: FreeReceiptDialogProps) {
  const preview = usePreviewFreeReceipt(customerId);
  const create = useCreateFreeReceipt(customerId);
  const { data: periods } = usePeriodsForSelector();

  // Un solo estado para el formulario: lo capturado, lo que cubre y qué campos ya escribió Tesorería a
  // mano. Cada cambio parte del estado ANTERIOR, no del que vio el último dibujado: dos eventos
  // seguidos no se pisan entre sí.
  const [form, setForm] = useState<FormState>({ draft: EMPTY_FREE_RECEIPT_DRAFT, selection: EMPTY_COVER_SELECTION, manual: NO_MANUAL_FIELDS });
  const { selection } = form;
  const [touched, setTouched] = useState(false);
  const [step, setStep] = useState<'capture' | 'preview'>('capture');
  const [result, setResult] = useState<{ key: string; data: FreeReceiptPreview } | null>(null);
  const [serverError, setServerError] = useState<{ text: string; issues: string[] } | null>(null);

  const today = todayCdmx();
  const options = periodOptions(periods, statement);
  // Lo que se ve y se envía: lo capturado más lo que el formulario propone solo (concepto, periodo,
  // fechas y descripción) mientras Tesorería no lo haya escrito a mano. Se deriva en cada dibujado,
  // así la propuesta nunca se queda vieja (p. ej. si los periodos terminan de cargar después).
  const draft = proposeFreeReceiptDraft(form.draft, statement, selection, form.manual, options);
  const commissions = coverableCommissions(statement);
  const kitGroups = coverableKitGroups(statement);
  const debts = coverableDebts(statement);
  const errors = freeReceiptDraftErrors(draft, statement, selection, { today });
  const key = freeReceiptDraftKey(draft, selection);
  const current = result && result.key === key ? result.data : null;
  const busy = preview.isPending || create.isPending;
  const coveredSubtotal = selectionSubtotal(statement, selection);
  const debtTotal = selectionDebtTotal(statement, selection);
  const blockReason = previewBlockReason(current, abilities);

  // Cálculo del recibo, a la vista mientras se captura: el ISR de la tarifa lo da el servidor para el
  // subtotal del momento (con una pausa corta, para no pedirlo en cada tecla).
  const money = (amount: number) => formatMoney(amount, MXN);
  const subtotalNow = draftSubtotal(draft, statement, selection);
  const isrQuery = useFreeReceiptIsrCalculation(useDebouncedValue(subtotalNow, 350));
  const math = receiptMath({
    subtotal: subtotalNow,
    isrMode: draft.isrMode,
    capturedIsr: draft.isrMode === 'captured' ? parseMoneyInputAllowZero(draft.isr) : null,
    calculation: isrQuery.data,
  });
  const isrLines = math && math.calculatedIsr !== null ? isrCalculationLines(isrQuery.data, money) : [];
  const isrComparison = math ? capturedIsrComparison(math, money) : null;
  const mathPending =
    subtotalNow === null
      ? 'Captura el subtotal (o elige qué cubre) para ver el ISR y el total.'
      : draft.isrMode === 'captured'
        ? 'Captura el ISR retenido para ver el total.'
        : isrQuery.isError
          ? 'No se pudo calcular el ISR aquí; lo verás en la vista previa.'
          : 'Calculando el ISR…';

  const change = (patch: (prev: FormState) => Partial<FormState>) => {
    setForm((prev) => ({ ...prev, ...patch(prev) }));
    setServerError(null);
  };
  /** Cambia un campo; `markManual` avisa de que ese dato ya lo escribió Tesorería (deja de proponerse solo). */
  const set = <K extends keyof FreeReceiptDraft>(field: K, value: FreeReceiptDraft[K], markManual?: Partial<FreeReceiptManualFields>) =>
    change((prev) => ({
      // Se parte de lo que se VE, con lo propuesto incluido: al corregir «desde», «hasta» conserva su fecha propuesta.
      draft: { ...proposeFreeReceiptDraft(prev.draft, statement, prev.selection, prev.manual, options), [field]: value },
      manual: markManual ? { ...prev.manual, ...markManual } : prev.manual,
    }));
  const select = (next: (prev: CoverSelection) => CoverSelection) => change((prev) => ({ selection: next(prev.selection) }));

  const askPreview = async () => {
    setTouched(true);
    if (hasDraftErrors(errors) || busy) return;
    try {
      const data = await preview.mutateAsync(freeReceiptInputFromDraft(draft, statement, selection));
      setResult({ key, data });
      setServerError(null);
      setStep('preview');
    } catch (err) {
      setResult(null);
      setServerError({ text: statementWriteError(err, 'No se pudo calcular la vista previa'), issues: statementErrorIssues(err) });
    }
  };

  const register = async () => {
    if (!current || blockReason || busy) return;
    try {
      const saved = await create.mutateAsync(freeReceiptInputFromDraft(draft, statement, selection));
      toast.success(`Recibo libre registrado: ${formatMoney(saved.total, saved.currencyCode)} netos. Falta timbrarlo desde la lista.`);
      onDone();
    } catch (err) {
      setServerError({ text: statementWriteError(err, 'No se pudo registrar el recibo libre'), issues: statementErrorIssues(err) });
    }
  };

  // Un rechazo con varios motivos (422) los trae todos: se listan juntos; con uno solo, va el mensaje.
  const serverIssues = serverError && serverError.issues.length > 1 ? serverError.issues : [];
  const errorBox = serverError ? (
    <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive" data-testid="free-receipt-server-error">
      {serverIssues.length > 0 ? (
        <>
          <p className="font-medium">El servidor no lo aceptó:</p>
          <ul className="mt-1 list-disc pl-5">
            {serverIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </>
      ) : (
        <p>{serverError.text}</p>
      )}
    </div>
  ) : null;

  // ── Paso 2: vista previa ──────────────────────────────────────────────────
  if (step === 'preview' && current) {
    const isr = isrModeView(current, (amount) => formatMoney(amount, MXN));
    const payroll = previewPayrollNote(current);
    return (
      <div className="space-y-4" data-testid="free-receipt-preview">
        <DialogHeader>
          <DialogTitle>Timbrado libre · vista previa</DialogTitle>
          <DialogDescription>
            Así quedaría el recibo. Todavía no se guarda nada: revisa que el neto sea lo que recibió el distribuidor y regístralo. El timbre se
            pide después, desde la lista de recibos libres.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-border p-3">
          <p className="text-sm font-medium text-foreground">{current.description}</p>
          <p className="text-xs text-muted-foreground">
            {conceptLabel(current.concept)} · ampara del {formatDateOnly(current.periodStart)} al {formatDateOnly(current.periodEnd)}
            {current.periodName ? ` · ${current.periodName}` : ''}
          </p>
          <dl className="mt-2 divide-y divide-border">
            <Fact label="Subtotal (antes de ISR)" value={formatMoney(current.subtotal, MXN)} />
            <Fact label="ISR que calcula el sistema" value={formatMoney(current.calculatedIsr, MXN)} />
            <Fact
              label={current.isrMode === 'captured' ? 'ISR del recibo (el que capturaste)' : 'ISR del recibo (el que calcula el sistema)'}
              value={`− ${formatMoney(current.isr, MXN)}`}
              hint={isr.detail}
            />
            <Fact label={`Neto depositado el ${formatDateOnly(current.paidAt)}`} value={formatMoney(current.total, MXN)} strong />
          </dl>
          {current.isrCalculation ? (
            <div className="mt-2 space-y-1 border-t border-border pt-2 text-xs text-muted-foreground" data-testid="free-receipt-preview-math">
              <p className="font-medium text-foreground">Cómo se calculó</p>
              {current.isrMode === 'captured' ? <p>ISR del recibo: {money(current.isr)}, capturado por Tesorería. Con la tarifa el sistema calcularía:</p> : null}
              {isrCalculationLines(current.isrCalculation, money).map((line) => (
                <p key={line}>{line}</p>
              ))}
              <p>{receiptTotalLine(current, money)}</p>
            </div>
          ) : null}
          {current.reference ? <p className="mt-2 text-xs text-muted-foreground">Referencia: {current.reference}</p> : null}
          <p className="mt-1 text-xs text-muted-foreground">Motivo: {current.notes}</p>
        </div>

        <div className="rounded-md border border-border p-3 text-sm">
          <p className="font-medium text-foreground">
            Qué quedará marcado como pagado
            {current.covers.length > 1 ? <span className="font-normal text-muted-foreground"> · {formatInt(current.covers.length)} partidas</span> : null}
          </p>
          {current.covers.length === 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">Nada del sistema: el recibo cuenta como un pago más en su estado de cuenta.</p>
          ) : (
            // Un recibo puede cubrir hasta 200 partidas: la lista se desplaza dentro de su recuadro.
            <ul className="mt-1 max-h-56 divide-y divide-border overflow-y-auto pr-1">
              {current.covers.map((cover) => (
                <li key={`${cover.kind}-${cover.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5 text-xs">
                  <span className="text-foreground">{cover.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {cover.subtotal !== null ? formatMoney(cover.subtotal, MXN) : ''}
                    {cover.isr !== null ? ` − ISR ${formatMoney(cover.isr, MXN)} = ` : ''}
                    <strong className="text-foreground">{formatMoney(cover.amount, MXN)}</strong>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {payroll.tone === 'ok' ? <p className="text-xs text-green-700">Tiene los datos para su recibo de nómina.</p> : null}
        {payroll.tone === 'warn' ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <p className="font-medium">Le faltan datos para el recibo de nómina:</p>
            <ul className="mt-1 list-disc pl-5">
              {payroll.missing.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {current.errors.length > 0 ? (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive" data-testid="free-receipt-errors">
            <p className="font-medium">No se puede registrar así:</p>
            <ul className="mt-1 list-disc pl-5">
              {current.errors.map((issue) => (
                <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {current.warnings.length > 0 ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="free-receipt-warnings">
            <p className="font-medium">Revisa antes de registrar:</p>
            <ul className="mt-1 list-disc pl-5">
              {current.warnings.map((issue) => (
                <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {errorBox}
        {blockReason && current.errors.length === 0 ? (
          <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground" data-testid="free-receipt-blocked">
            {blockReason}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setStep('capture')} disabled={busy}>
            Corregir
          </Button>
          <Button type="button" onClick={() => void register()} disabled={busy || !!blockReason}>
            {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            Registrar recibo libre
          </Button>
        </DialogFooter>
      </div>
    );
  }

  // ── Paso 1: captura ───────────────────────────────────────────────────────
  const systemCount = commissions.length + kitGroups.length;
  const modeOptions: { mode: CoverMode; label: string; hint: string; disabled: boolean }[] = [
    { mode: 'none', label: 'Nada del sistema', hint: 'Un pago que el sistema no tiene registrado.', disabled: false },
    {
      mode: 'system',
      label: 'Comisiones y bonos pendientes',
      hint: systemCount > 0 ? 'Quedan pagados con este recibo; el subtotal es la suma de lo elegido.' : 'No hay comisiones ni bonos pendientes que se puedan cubrir.',
      disabled: systemCount === 0,
    },
    {
      mode: 'debts',
      label: 'Adeudos capturados a mano',
      hint: debts.length > 0 ? 'Dejan de contar como pendientes.' : 'No hay adeudos manuales por cubrir.',
      disabled: debts.length === 0,
    },
  ];

  return (
    <form
      className="space-y-4"
      // Sin la validación del navegador: lo que falta se dice en español junto a cada campo.
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void askPreview();
      }}
      data-testid="free-receipt-form"
    >
      <DialogHeader>
        <DialogTitle>Timbrado libre</DialogTitle>
        <DialogDescription>
          Recibo de nómina por el importe que realmente se depositó. Primero se ve la vista previa, luego se registra y al final se timbra desde la
          lista.
        </DialogDescription>
      </DialogHeader>

      {abilities.freeReceiptNotice ? (
        <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground" data-testid="free-receipt-off">
          {abilities.freeReceiptNotice} Puedes llenar el formulario y ver la vista previa; no se podrá registrar.
        </p>
      ) : null}

      <fieldset className="space-y-2" disabled={busy}>
        <legend className="text-sm font-medium text-foreground">¿Qué cubre este recibo?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {modeOptions.map((option) => {
            const selected = selection.mode === option.mode;
            return (
              <label
                key={option.mode}
                className={`flex gap-2 rounded-md border px-3 py-2 text-sm ${option.disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${
                  selected ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50'
                }`}
              >
                <input
                  type="radio"
                  name="free-receipt-cover-mode"
                  className="mt-1 accent-primary"
                  checked={selected}
                  disabled={option.disabled}
                  onChange={() => select(() => ({ ...EMPTY_COVER_SELECTION, mode: option.mode }))}
                />
                <span>
                  <span className="font-medium text-foreground">{option.label}</span>
                  <span className="block text-xs text-muted-foreground">{option.hint}</span>
                </span>
              </label>
            );
          })}
        </div>

        {selection.mode === 'system' ? (
          <div className="space-y-1 rounded-md border border-border p-3" data-testid="free-receipt-system-covers">
            {commissions.map((row) => (
              <label key={row.commissionId} className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={selection.commissionIds.includes(row.commissionId)}
                  onCheckedChange={(value) => select((prev) => ({ ...prev, commissionIds: toggle(prev.commissionIds, row.commissionId, value === true) }))}
                />
                <span className="flex flex-1 flex-wrap justify-between gap-x-4">
                  <span className="text-foreground">Comisión de {row.periodName}</span>
                  <span className="tabular-nums text-muted-foreground">subtotal {formatMoney(row.subtotal, MXN)}</span>
                </span>
              </label>
            ))}
            {kitGroups.map((group) => (
              <label key={group.key} className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={selection.kitGroupKeys.includes(group.key)}
                  onCheckedChange={(value) => select((prev) => ({ ...prev, kitGroupKeys: toggle(prev.kitGroupKeys, group.key, value === true) }))}
                />
                <span className="flex flex-1 flex-wrap justify-between gap-x-4">
                  <span className="text-foreground">
                    {formatInt(group.bonuses)} {group.bonuses === 1 ? 'bono' : 'bonos'} de inscripción · {groupLabel(group)}
                  </span>
                  <span className="tabular-nums text-muted-foreground">subtotal {formatMoney(group.subtotal, MXN)}</span>
                </span>
              </label>
            ))}
          </div>
        ) : null}

        {selection.mode === 'debts' ? (
          <div className="space-y-1 rounded-md border border-border p-3" data-testid="free-receipt-debt-covers">
            {debts.map((entry) => (
              <label key={entry.entryId} className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={selection.entryIds.includes(entry.entryId)}
                  onCheckedChange={(value) => select((prev) => ({ ...prev, entryIds: toggle(prev.entryIds, entry.entryId, value === true) }))}
                />
                <span className="flex flex-1 flex-wrap justify-between gap-x-4">
                  <span className="text-foreground">
                    Adeudo del {formatDateOnly(entry.entryDate)} · {conceptLabel(entry.concept)}
                    {entry.periodName ? ` · ${entry.periodName}` : ''}
                    <span className="block text-xs text-muted-foreground">{entry.notes}</span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">{formatMoney(entry.amount, MXN)} netos</span>
                </span>
              </label>
            ))}
            {debtTotal !== null ? (
              <p className="pt-1 text-xs text-muted-foreground">
                Adeudos elegidos: {formatMoney(debtTotal, MXN)} netos. El subtotal del recibo (antes de ISR) lo capturas tú.
              </p>
            ) : null}
          </div>
        ) : null}
        {touched && errors.covers ? <p className="text-xs text-destructive">{errors.covers}</p> : null}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="free-receipt-concept">¿De qué es?</Label>
          <Select value={draft.concept || undefined} onValueChange={(value) => set('concept', value as StatementConcept, { concept: true })} disabled={busy}>
            <SelectTrigger id="free-receipt-concept" className="w-full" aria-invalid={touched && !!errors.concept}>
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
          <Label htmlFor="free-receipt-period">Periodo de referencia (opcional)</Label>
          <Select
            value={draft.periodId || NO_PERIOD}
            onValueChange={(value) => set('periodId', value === NO_PERIOD ? '' : value, { period: true })}
            disabled={busy}
          >
            <SelectTrigger id="free-receipt-period" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_PERIOD}>Sin periodo</SelectItem>
              {options.map((period) => (
                <SelectItem key={period.id} value={period.id}>
                  {period.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="free-receipt-start">Ampara desde</Label>
          <Input
            id="free-receipt-start"
            type="date"
            value={draft.periodStart}
            onChange={(e) => set('periodStart', e.target.value, { dates: true })}
            disabled={busy}
            aria-invalid={touched && !!errors.periodStart}
          />
          {touched && errors.periodStart ? <p className="text-xs text-destructive">{errors.periodStart}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="free-receipt-end">Hasta</Label>
          <Input
            id="free-receipt-end"
            type="date"
            value={draft.periodEnd}
            onChange={(e) => set('periodEnd', e.target.value, { dates: true })}
            disabled={busy}
            aria-invalid={touched && !!errors.periodEnd}
          />
          {touched && errors.periodEnd ? <p className="text-xs text-destructive">{errors.periodEnd}</p> : null}
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="free-receipt-description">Descripción (sale impresa en el recibo)</Label>
            <span
              className={`text-xs tabular-nums ${draft.description.length > FREE_RECEIPT_DESCRIPTION_MAX ? 'text-destructive' : 'text-muted-foreground'}`}
              data-testid="free-receipt-description-count"
            >
              {draft.description.length} / {FREE_RECEIPT_DESCRIPTION_MAX}
            </span>
          </div>
          <Input
            id="free-receipt-description"
            value={draft.description}
            onChange={(e) => set('description', e.target.value, { description: true })}
            disabled={busy}
            maxLength={FREE_RECEIPT_DESCRIPTION_MAX}
            placeholder="Bono de inscripción del 12 oct 2026 al 29 nov 2026"
            aria-invalid={touched && !!errors.description}
          />
          {touched && errors.description ? <p className="text-xs text-destructive">{errors.description}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="free-receipt-paid">Fecha del depósito</Label>
          <Input
            id="free-receipt-paid"
            type="date"
            max={today}
            value={draft.paidAt}
            onChange={(e) => set('paidAt', e.target.value)}
            disabled={busy}
            aria-invalid={touched && !!errors.paidAt}
          />
          {touched && errors.paidAt ? <p className="text-xs text-destructive">{errors.paidAt}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="free-receipt-reference">Referencia (opcional)</Label>
          <Input
            id="free-receipt-reference"
            value={draft.reference}
            onChange={(e) => set('reference', e.target.value)}
            disabled={busy}
            maxLength={STATEMENT_REFERENCE_MAX}
            placeholder="SPEI, folio de la transferencia…"
            aria-invalid={touched && !!errors.reference}
          />
          {touched && errors.reference ? <p className="text-xs text-destructive">{errors.reference}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="free-receipt-subtotal">Subtotal (antes de ISR)</Label>
          {selection.mode === 'system' ? (
            <>
              <Input
                id="free-receipt-subtotal"
                value={coveredSubtotal !== null ? formatMoney(coveredSubtotal, MXN) : ''}
                readOnly
                disabled
                placeholder="Elige qué cubre"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">Es la suma de lo elegido arriba; no se captura.</p>
            </>
          ) : (
            <Input
              id="free-receipt-subtotal"
              inputMode="decimal"
              autoComplete="off"
              value={draft.subtotal}
              onChange={(e) => set('subtotal', e.target.value)}
              disabled={busy}
              placeholder="0.00"
              aria-invalid={touched && !!errors.subtotal}
              className="font-mono"
            />
          )}
          {touched && errors.subtotal ? <p className="text-xs text-destructive">{errors.subtotal}</p> : null}
        </div>
        <fieldset className="space-y-1.5" disabled={busy}>
          <legend className="text-sm font-medium text-foreground">ISR del recibo</legend>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="radio"
              name="free-receipt-isr-mode"
              className="accent-primary"
              checked={draft.isrMode === 'calculated'}
              onChange={() => set('isrMode', 'calculated')}
            />
            Lo calcula el sistema
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="radio"
              name="free-receipt-isr-mode"
              className="accent-primary"
              checked={draft.isrMode === 'captured'}
              onChange={() => set('isrMode', 'captured')}
            />
            Lo capturo yo (lo que realmente se retuvo)
          </label>
          {draft.isrMode === 'captured' ? (
            <Input
              id="free-receipt-isr"
              aria-label="ISR retenido"
              inputMode="decimal"
              autoComplete="off"
              value={draft.isr}
              onChange={(e) => set('isr', e.target.value)}
              placeholder="0.00"
              aria-invalid={touched && !!errors.isr}
              className="font-mono"
            />
          ) : (
            <p className="text-xs text-muted-foreground">Con la tarifa mensual de asimilados sobre el subtotal; el cálculo aparece abajo.</p>
          )}
          {touched && errors.isr ? <p className="text-xs text-destructive">{errors.isr}</p> : null}
        </fieldset>
        <div className="rounded-md border border-border bg-muted/30 p-3 sm:col-span-2" data-testid="free-receipt-math" aria-live="polite">
          <p className="text-sm font-medium text-foreground">Cálculo del recibo</p>
          {math ? (
            <>
              {/* Los tres números en un renglón (en celular, uno debajo del otro) para no alargar el formulario. */}
              <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Subtotal (antes de ISR)</dt>
                  <dd className="font-medium tabular-nums text-foreground">{money(math.subtotal)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    {math.isrSource === 'captured' ? 'ISR (el que capturaste)' : 'ISR (lo calcula el sistema)'}
                  </dt>
                  <dd className="font-medium tabular-nums text-foreground">− {money(math.isr)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Total a depositar (neto)</dt>
                  <dd className="text-base font-bold tabular-nums text-primary">{money(math.total)}</dd>
                </div>
              </dl>
              <div className="mt-2 space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Cómo se calculó</p>
                {math.isrSource === 'captured' ? (
                  <p>
                    ISR del recibo: {money(math.isr)}, capturado por Tesorería.{isrComparison ? ` ${isrComparison}` : ''}
                    {isrLines.length > 0 ? ' Con la tarifa:' : ''}
                  </p>
                ) : null}
                {isrLines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <p>{receiptTotalLine(math, money)}</p>
              </div>
            </>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">{mathPending}</p>
          )}
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="free-receipt-notes">Motivo</Label>
          <Textarea
            id="free-receipt-notes"
            value={draft.notes}
            onChange={(e) => set('notes', e.target.value)}
            disabled={busy}
            maxLength={STATEMENT_NOTES_MAX}
            rows={2}
            placeholder="Ej. un solo depósito de tres semanas de bono, con el ISR sobre la suma"
            aria-invalid={touched && !!errors.notes}
          />
          {touched && errors.notes ? <p className="text-xs text-destructive">{errors.notes}</p> : null}
        </div>
      </div>

      {errorBox}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          {preview.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
          Ver vista previa
        </Button>
      </DialogFooter>
    </form>
  );
}

export default FreeReceiptDialog;
