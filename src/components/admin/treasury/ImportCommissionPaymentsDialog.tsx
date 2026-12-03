'use client';

// ImportCommissionPaymentsDialog — «Subir Excel de pagos»: registrar EN MASA los
// depósitos de comisiones con el archivo con el que Tesorería los hizo
// (Tesorería › Comisiones › Pagos y recibos de nómina). Sistemas (Diego,
// 3-dic-2026): "tanto de forma individual uno por uno como de forma masiva".
//
// Flujo: elegir el .xlsx → «Ver vista previa» (el servidor lee el archivo y dice
// qué pasa con cada renglón, sin escribir nada) → «Registrar N pagos». Al
// registrar, el servidor vuelve a leer el archivo y, si ya no saldrían los
// mismos N de la vista previa, no escribe nada. Los importes no se capturan: se
// guardan los que calculó el sistema, y si el Excel trae otros, ese renglón no
// se registra. Registrar no timbra nada: el siguiente paso es «Timbrar las listas».
// Renderizar con `key` distinta por apertura para que arranque limpio.

import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useImportCommissionPayments } from '@/hooks/useCommissionReceipts';
import { apiErrorMessage } from '@/lib/api-error';
import { columnsReadText, importFileProblem, importNotice, importWarnings, paidAtProblem, rejectedGroups } from '@/lib/treasury/commission-payments';
import type { CommissionPaymentsImportResult, CommissionReceiptPeriod } from '@/types/commission-receipts';
import { formatDateOnly, formatInt, formatMoney, todayCdmx } from './treasury-format';

const money = (n: number) => formatMoney(n, 'MXN');
/** Renglones que se enseñan por lista; el resto se resume ("y N más"). */
const MAX_LISTED = 100;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: CommissionReceiptPeriod | undefined;
}

export function ImportCommissionPaymentsDialog({ open, onOpenChange, period }: Props) {
  const mutation = useImportCommissionPayments();
  const [file, setFile] = useState<File | null>(null);
  const [paidAt, setPaidAt] = useState('');
  const [reference, setReference] = useState('');
  const [sheet, setSheet] = useState('');
  const [preview, setPreview] = useState<CommissionPaymentsImportResult | null>(null);
  const fileId = useId();
  const dateId = useId();
  const referenceId = useId();
  const sheetId = useId();

  const today = todayCdmx();
  const pending = mutation.isPending;
  const fileProblem = importFileProblem(file);
  const dateProblem = period ? paidAtProblem(paidAt, { periodEndDate: period.endDate, periodName: period.name, today, required: false }) : null;
  const canPreview = !!period && !!file && !fileProblem && !dateProblem && !pending;

  const runPreview = async (sheetName: string) => {
    if (!period || !file) return;
    try {
      const result = await mutation.mutateAsync({
        periodNumber: period.periodNumber,
        file,
        ...(sheetName ? { sheet: sheetName } : {}),
        ...(paidAt ? { paidAt } : {}),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
      });
      setPreview(result);
    } catch (err) {
      setPreview(null);
      toast.error(apiErrorMessage(err, 'No se pudo leer el archivo.'), { duration: 10000 });
    }
  };

  const apply = async () => {
    if (!period || !file || !preview || preview.summary.ok === 0) return;
    try {
      const result = await mutation.mutateAsync({
        periodNumber: period.periodNumber,
        file,
        ...(sheet ? { sheet } : {}),
        ...(paidAt ? { paidAt } : {}),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        apply: true,
        expectedOk: preview.summary.ok,
      });
      const notice = importNotice(result);
      if (notice.tone === 'success') toast.success(notice.text, { duration: 12000 });
      else if (notice.tone === 'warning') toast.warning(notice.text, { duration: 12000 });
      else toast.error(notice.text, { duration: 12000 });
      onOpenChange(false);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudieron registrar los pagos.'), { duration: 12000 });
    }
  };

  /** Cualquier cambio en el formulario invalida la vista previa: hay que volver a verla. */
  const touch = () => setPreview(null);

  const okRows = preview ? preview.rows.filter((r) => r.status === 'ok') : [];
  const groups = preview ? rejectedGroups(preview.rows) : [];
  const warnings = preview ? importWarnings(preview.file, paidAt) : [];
  const cell = 'px-2 py-1.5 align-top';

  return (
    <Dialog open={open} onOpenChange={(o) => (pending ? undefined : onOpenChange(o))}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Subir Excel de pagos de comisiones</DialogTitle>
          <DialogDescription>
            {period ? `Comisiones de ${period.name}. ` : ''}Registra de una vez los depósitos del archivo con el que pagaste. Primero verás qué pasaría con cada renglón;
            nada se guarda hasta que lo confirmes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={fileId}>Archivo de Excel (.xlsx)</Label>
            <Input
              id={fileId}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={pending}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setSheet('');
                touch();
              }}
            />
            {file && fileProblem ? (
              <p className="text-xs text-destructive">{fileProblem}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Debe traer una columna <strong>ID</strong> (número de distribuidor) y, de preferencia, <strong>FECHA DE PAGO</strong>. Si además trae GANANCIA, ISR y
                TOTAL, se cotejan con lo calculado. Nombres, CLABE y demás columnas no se leen.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={dateId}>Fecha del depósito (para renglones sin fecha)</Label>
              <Input
                id={dateId}
                type="date"
                value={paidAt}
                max={today}
                disabled={pending}
                onChange={(e) => {
                  setPaidAt(e.target.value);
                  touch();
                }}
                aria-invalid={!!dateProblem}
              />
              {dateProblem ? (
                <p className="text-xs text-destructive">{dateProblem}</p>
              ) : (
                <p className="text-xs text-muted-foreground">Opcional. Solo se usa en los renglones que no traen su fecha.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={referenceId}>Referencia (opcional)</Label>
              <Input
                id={referenceId}
                value={reference}
                maxLength={100}
                placeholder="Ej.: Dispersión comisiones noviembre"
                disabled={pending}
                onChange={(e) => {
                  setReference(e.target.value);
                  touch();
                }}
              />
            </div>
          </div>

          {!preview && (
            <Button variant="outline" onClick={() => void runPreview(sheet)} disabled={!canPreview}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Ver vista previa
            </Button>
          )}

          {preview && (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-foreground">
                    Vista previa · {formatInt(preview.file.read)} {preview.file.read === 1 ? 'renglón leído' : 'renglones leídos'} de la hoja «{preview.file.sheet}»
                  </p>
                  <p className="text-xs text-muted-foreground">Columnas que se leyeron: {columnsReadText(preview.file)}</p>
                </div>
                {preview.file.sheets.length > 1 && (
                  <div className="space-y-1">
                    <Label htmlFor={sheetId} className="text-xs">
                      Hoja
                    </Label>
                    <select
                      id={sheetId}
                      className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                      value={preview.file.sheet}
                      disabled={pending}
                      onChange={(e) => {
                        setSheet(e.target.value);
                        void runPreview(e.target.value);
                      }}
                    >
                      {preview.file.sheets.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {warnings.length > 0 && (
                <ul className="space-y-1 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                  {warnings.map((w) => (
                    <li key={w} className="flex items-start gap-1.5">
                      <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">Se registran</p>
                  <p className="text-2xl font-bold tabular-nums text-emerald-900">{formatInt(preview.summary.ok)}</p>
                  <p className="text-xs text-emerald-900">
                    comisión {money(preview.summary.subtotal)} · ISR {money(preview.summary.isr)} · neto {money(preview.summary.total)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">No se registran</p>
                  <p className="text-2xl font-bold tabular-nums text-foreground">{formatInt(preview.summary.rejected)}</p>
                  <p className="text-xs text-muted-foreground">
                    {groups.length === 0 ? 'Todos los renglones pasan.' : groups.map((g) => `${g.label}: ${formatInt(g.rows.length)}`).join(' · ')}
                  </p>
                </div>
              </div>

              {groups.length > 0 && (
                <div>
                  <p className="mb-1 text-sm font-semibold text-foreground">Los que no se registran y por qué</p>
                  <div className="max-h-56 overflow-auto rounded-md border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-muted text-muted-foreground">
                        <tr>
                          <th className={cell}>Renglón</th>
                          <th className={cell}>ID</th>
                          <th className={cell}>Distribuidor</th>
                          <th className={cell}>Motivo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {groups
                          .flatMap((g) => g.rows.map((r) => ({ r, label: g.label })))
                          .slice(0, MAX_LISTED)
                          .map(({ r, label }, i) => (
                            <tr key={`${r.row ?? i}-${r.customerNumber}`}>
                              <td className={`${cell} tabular-nums text-muted-foreground`}>{r.row ?? '—'}</td>
                              <td className={`${cell} tabular-nums`}>{r.customerNumber}</td>
                              <td className={cell}>{r.customerName ?? '—'}</td>
                              <td className={cell}>
                                <span className="font-medium text-foreground">{label}.</span> {r.message}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {preview.summary.rejected > MAX_LISTED && (
                    <p className="mt-1 text-xs text-muted-foreground">Se enseñan los primeros {MAX_LISTED}; hay {formatInt(preview.summary.rejected - MAX_LISTED)} más.</p>
                  )}
                </div>
              )}

              {okRows.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold text-foreground">Ver los {formatInt(okRows.length)} que sí se registran</summary>
                  <div className="mt-1 max-h-56 overflow-auto rounded-md border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-muted text-muted-foreground">
                        <tr>
                          <th className={cell}>Renglón</th>
                          <th className={cell}>ID</th>
                          <th className={cell}>Distribuidor</th>
                          <th className={cell}>Fecha del depósito</th>
                          <th className={`${cell} text-right`}>Neto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {okRows.slice(0, MAX_LISTED).map((r, i) => (
                          <tr key={`${r.row ?? i}-${r.customerNumber}`}>
                            <td className={`${cell} tabular-nums text-muted-foreground`}>{r.row ?? '—'}</td>
                            <td className={`${cell} tabular-nums`}>{r.customerNumber}</td>
                            <td className={cell}>{r.customerName ?? '—'}</td>
                            <td className={cell}>{formatDateOnly(r.paidAt)}</td>
                            <td className={`${cell} text-right tabular-nums`}>{money(r.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {okRows.length > MAX_LISTED && (
                    <p className="mt-1 text-xs text-muted-foreground">Se enseñan los primeros {MAX_LISTED}; hay {formatInt(okRows.length - MAX_LISTED)} más.</p>
                  )}
                </details>
              )}

              <p className="text-xs text-muted-foreground">
                Se guardan los importes que calculó el sistema. Registrar los pagos no timbra nada ni le avisa a nadie: el siguiente paso es «Timbrar las listas».
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={() => void apply()} disabled={pending || !preview || preview.summary.ok === 0}>
            {pending && preview && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            {preview && preview.summary.ok > 0
              ? `Registrar ${formatInt(preview.summary.ok)} ${preview.summary.ok === 1 ? 'pago' : 'pagos'}`
              : 'Registrar pagos'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
