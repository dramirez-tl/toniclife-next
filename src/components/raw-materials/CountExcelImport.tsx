'use client';

// Captura del inventario físico con la plantilla de Excel (lo principal).
//
// Dos pasos, para que nada se guarde a ciegas:
//   1. Se elige el archivo y el API solo lo REVISA (apply = false): cuántos
//      renglones leyó, cuántos venían sin cantidad y cuáles tienen problema.
//   2. Si ninguno tiene problema, «Guardar N renglones» manda el MISMO archivo
//      con apply = true. Con un solo renglón malo no se guarda nada.
// Subir el archivo nunca mueve existencias: eso pasa hasta aplicar el inventario.

import { useRef, useState } from 'react';
import {
  ArrowPathIcon,
  ArrowUpTrayIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  TableCellsIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useImportRawCount } from '@/hooks/useRawMaterials';
import { rawErrorMessage } from '@/lib/raw-materials';
import type { RawCountImportResult } from '@/types/raw-materials';
import { CountTemplateButtons } from './CountBits';

const MAX_FILE_BYTES = 8 * 1024 * 1024;
/** El API devuelve como máximo 500 renglones con problema. */
const API_ERROR_CAP = 500;
const ERRORS_PER_PAGE = 25;

const formatNumber = (n: number) => n.toLocaleString('es-MX');

interface CountExcelImportProps {
  countId: string;
  warehouseId: string;
  /** Renglones que el inventario ya tiene capturados. */
  capturedLines: number;
}

export function CountExcelImport({ countId, warehouseId, capturedLines }: CountExcelImportProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const importCount = useImportRawCount();
  const [file, setFile] = useState<File | null>(null);
  const [review, setReview] = useState<RawCountImportResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const [errorPage, setErrorPage] = useState(1);

  const reviewing = importCount.isPending && importCount.variables?.apply === false;
  const saving = importCount.isPending && importCount.variables?.apply === true;

  const reset = () => {
    setFile(null);
    setReview(null);
    setProblem(null);
    setReplace(false);
    setErrorPage(1);
  };

  const handleFile = async (picked: File | undefined) => {
    if (!picked) return;
    setReview(null);
    setErrorPage(1);
    setReplace(false);
    if (!/\.xlsx$/i.test(picked.name)) {
      setFile(null);
      setProblem('El archivo debe ser un Excel con terminación .xlsx (la plantilla que se baja aquí).');
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      setFile(null);
      setProblem('El archivo pesa más de 8 MB. Quita hojas o imágenes que no sean de la plantilla.');
      return;
    }
    setFile(picked);
    setProblem(null);
    try {
      const result = await importCount.mutateAsync({ id: countId, file: picked, apply: false, replace: false });
      setReview(result);
    } catch (err) {
      setFile(null);
      setProblem(rawErrorMessage(err, 'No se pudo revisar el archivo. Vuelve a intentar.'));
    }
  };

  const save = async () => {
    if (!file || !review) return;
    try {
      const result = await importCount.mutateAsync({ id: countId, file, apply: true, replace });
      if (result.saved) {
        toast.success(
          `${formatNumber(result.valid)} ${result.valid === 1 ? 'renglón guardado' : 'renglones guardados'} en el inventario` +
            (result.replaced ? ' (se reemplazó lo capturado antes)' : ''),
        );
        reset();
      } else {
        // Algo cambió entre la revisión y el guardado: se muestra la revisión nueva.
        setReview(result);
        setErrorPage(1);
        toast.error('No se guardó: el archivo tiene renglones con problema. Revisa la lista.');
      }
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudieron guardar los renglones'));
    }
  };

  const errors = review?.errors ?? [];
  const errorPages = Math.max(1, Math.ceil(errors.length / ERRORS_PER_PAGE));
  const safeErrorPage = Math.min(errorPage, errorPages);
  const shownErrors = errors.slice((safeErrorPage - 1) * ERRORS_PER_PAGE, safeErrorPage * ERRORS_PER_PAGE);
  const errorCountText = errors.length >= API_ERROR_CAP ? `${formatNumber(API_ERROR_CAP)} o más` : formatNumber(errors.length);
  const canSave = !!review && errors.length === 0 && review.valid > 0;

  return (
    <Card className="py-0">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100">
            <TableCellsIcon className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">Capturar con la plantilla de Excel</h2>
            <p className="text-sm text-gray-600">
              Lo más rápido cuando son muchos lotes. Subir el archivo no mueve existencias.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-900">1. Baja la plantilla y llénala</p>
          <CountTemplateButtons warehouseId={warehouseId} size="sm" />
          <p className="text-xs text-gray-600">
            Un renglón por lote: <strong>Clave</strong>, <strong>Lote</strong>, <strong>Caducidad</strong> como
            AAAA-MM-DD y <strong>Cantidad contada</strong> en la unidad de la columna «Unidad» (gramos, mililitros o
            piezas: 12.5 kg se escribe 12500). El costo es opcional y va por gramo, mililitro o pieza. Un renglón sin
            cantidad no se toma en cuenta; para decir que no hay, escribe 0.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-900">2. Sube la plantilla llena para revisarla</p>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Archivo de Excel con el conteo"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              // Se limpia para poder elegir de nuevo el mismo archivo ya corregido.
              e.target.value = '';
              void handleFile(picked);
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => inputRef.current?.click()} disabled={importCount.isPending}>
              {reviewing ? <ArrowPathIcon className="h-5 w-5 animate-spin" /> : <ArrowUpTrayIcon className="h-5 w-5" />}
              {reviewing ? 'Revisando el archivo…' : file ? 'Elegir otro archivo' : 'Elegir archivo de Excel'}
            </Button>
            {file && (
              <span className="min-w-0 truncate text-sm text-gray-700" title={file.name}>
                {file.name}
              </span>
            )}
          </div>
          {problem && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {problem}
            </p>
          )}
        </div>

        {review && (
          <div className="space-y-3 rounded-md border border-border bg-gray-50 p-4" aria-live="polite">
            <p className="text-sm font-medium text-gray-900">Revisión del archivo (hoja «{review.sheet}»)</p>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <ReviewNumber label="Renglones con cantidad" value={formatNumber(review.read)} />
              <ReviewNumber label="Sin cantidad (no contados)" value={formatNumber(review.blank)} />
              <ReviewNumber label="Correctos" value={formatNumber(review.valid)} tone="ok" />
              <ReviewNumber
                label="Con problema"
                value={errors.length === 0 ? '0' : errorCountText}
                tone={errors.length > 0 ? 'danger' : undefined}
              />
            </dl>

            {errors.length > 0 ? (
              <>
                <p className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>
                    No se guardó nada. Corrige estos renglones en tu archivo de Excel y vuelve a subirlo
                    {errors.length >= API_ERROR_CAP ? ' (se muestran los primeros 500)' : ''}.
                  </span>
                </p>
                <div className="overflow-x-auto rounded-md border border-border bg-white">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="border-b border-border bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                        <th className="px-3 py-2 font-medium">Renglón de Excel</th>
                        <th className="px-3 py-2 font-medium">Clave</th>
                        <th className="px-3 py-2 font-medium">Qué hay que corregir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownErrors.map((e, i) => (
                        <tr key={`${e.row}-${i}`} className="border-b border-border last:border-0">
                          <td className="px-3 py-2 tabular-nums text-gray-900">{e.row}</td>
                          <td className="px-3 py-2 font-mono text-gray-900">
                            {e.code ?? <span className="font-sans text-gray-400">Sin clave</span>}
                          </td>
                          <td className="px-3 py-2 text-gray-700">{e.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {errorPages > 1 && (
                  <div className="flex items-center justify-between gap-3 text-sm text-gray-600">
                    <span>
                      Página {safeErrorPage} de {errorPages}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setErrorPage(safeErrorPage - 1)}
                        disabled={safeErrorPage <= 1}
                      >
                        Anteriores
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setErrorPage(safeErrorPage + 1)}
                        disabled={safeErrorPage >= errorPages}
                      >
                        Siguientes
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : review.valid === 0 ? (
              <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
                <span>
                  El archivo no trae ninguna cantidad contada. Llena la columna «Cantidad contada» de la hoja
                  «Inventario» y vuelve a subirlo.
                </span>
              </p>
            ) : (
              <>
                <p className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                  <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>
                    El archivo está correcto. Falta guardarlo: todavía no se ha guardado ningún renglón.
                  </span>
                </p>
                {capturedLines > 0 && (
                  <div className="flex items-start gap-3 rounded-md border border-border bg-white p-3">
                    <Switch
                      id="mp-count-import-replace"
                      checked={replace}
                      onCheckedChange={setReplace}
                      disabled={saving}
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <Label htmlFor="mp-count-import-replace" className="text-sm font-medium text-gray-900">
                        Reemplazar lo ya capturado
                      </Label>
                      <p className="text-xs text-gray-600">
                        {replace
                          ? `Encendido: se borran los ${formatNumber(capturedLines)} renglones capturados antes y queda solo lo del archivo.`
                          : 'Apagado: lo del archivo se agrega a lo capturado; si un lote ya estaba, se actualiza con lo del archivo.'}
                      </p>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" onClick={save} disabled={!canSave || importCount.isPending}>
                    {saving && <ArrowPathIcon className="h-5 w-5 animate-spin" />}
                    {saving
                      ? 'Guardando…'
                      : `Guardar ${formatNumber(review.valid)} ${review.valid === 1 ? 'renglón' : 'renglones'}`}
                  </Button>
                  <Button type="button" variant="ghost" onClick={reset} disabled={importCount.isPending}>
                    Descartar archivo
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ReviewNumber({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'danger' }) {
  return (
    <div className="rounded-md border border-border bg-white p-3">
      <dt className="text-xs text-gray-600">{label}</dt>
      <dd
        className={
          tone === 'danger'
            ? 'text-xl font-bold tabular-nums text-red-700'
            : tone === 'ok'
              ? 'text-xl font-bold tabular-nums text-emerald-700'
              : 'text-xl font-bold tabular-nums text-gray-900'
        }
      >
        {value}
      </dd>
    </div>
  );
}
