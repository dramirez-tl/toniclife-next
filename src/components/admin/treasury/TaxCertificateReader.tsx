'use client';

// TaxCertificateReader — «Leer su Constancia de Situación Fiscal» (Sistemas/Diego, 22-dic-2026:
// "un espacio para subir un PDF con la constancia… valide que sí sea el archivo y extraiga la
// información para, aparte de guardar ese archivo como evidencia, se completen los campos… para
// agilizar el llenado y no tener errores de dedo").
//
// Tesorería sube el PDF, el servidor lo lee (Claude Sonnet) y dice si es una constancia y qué
// trae. Aquí se muestra lo leído junto a lo que hoy dice el formulario; con «Usar estos datos»
// se copia al formulario y el PDF se guarda en el expediente como su constancia (pendiente de
// validar). Nada se guarda solo: los datos se graban con el «Guardar» de siempre.

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FileUpload } from '@/components/ui/FileUpload';
import { useReadTaxCertificate, useUploadReadinessDocument } from '@/hooks/useTreasuryReadiness';
import type { PayrollReceiverDraft } from '@/lib/treasury/payroll-receiver';
import {
  TAX_CERTIFICATE_MAX_MB,
  appliedLabels,
  certificatePatch,
  certificateRows,
  evidenceNote,
  isCompanyCertificate,
  issuedLabel,
  joinLabels,
  needsOwnerConfirmation,
  readerErrorMessage,
  type CertificateFieldRow,
} from '@/lib/treasury/tax-certificate';
import type { TaxCertificateReading } from '@/types/tax-certificate';
import { treasuryErrorMessage } from './treasury-error';

interface TaxCertificateReaderProps {
  customerId: string;
  /** Lo que hoy dice el formulario (para decir qué cambia). */
  draft: PayrollReceiverDraft;
  /** El servidor admite capturar el nombre del recibo. */
  canEditName: boolean;
  /** El formulario está guardando o timbrando. */
  disabled?: boolean;
  /** Copia al formulario lo leído. */
  onApply: (patch: Partial<PayrollReceiverDraft>) => void;
}

interface Outcome {
  /** Campos que se copiaron al formulario ("nombre", "RFC"…). */
  applied: string[];
  /** Qué pasó con el PDF. */
  pdf: 'stored' | 'failed' | 'not_stored';
  pdfError?: string;
}

function rowNote(row: CertificateFieldRow): { text: string; tone: string } {
  switch (row.state) {
    case 'fill':
      return { text: 'Se llena', tone: 'text-emerald-700' };
    case 'replace':
      return { text: `Sustituye a «${row.current}»`, tone: 'text-amber-700' };
    case 'same':
      return { text: 'Ya está igual', tone: 'text-gray-500' };
    default:
      return { text: row.note ?? '', tone: row.state === 'missing' ? 'text-amber-700' : 'text-gray-500' };
  }
}

export function TaxCertificateReader({ customerId, draft, canEditName, disabled = false, onApply }: TaxCertificateReaderProps) {
  const read = useReadTaxCertificate();
  const upload = useUploadReadinessDocument();
  const [file, setFile] = useState<File | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const reading: TaxCertificateReading | undefined = read.data;
  const busy = read.isPending || upload.isPending;

  const reset = () => {
    setFile(null);
    setOwnerConfirmed(false);
    setOutcome(null);
    read.reset();
    setResetKey((k) => k + 1);
  };

  const pick = (picked: File | null) => {
    setOwnerConfirmed(false);
    setOutcome(null);
    read.reset();
    setFile(picked);
    if (picked) read.mutate({ customerId, file: picked });
  };

  const rows = reading?.data ? certificateRows(reading.data, draft, { canEditName }) : [];
  const patch = certificatePatch(rows);
  const hasPatch = Object.keys(patch).length > 0;
  const canStore = !!reading?.evidence.canStore && !!file;
  const mustConfirm = !!reading && needsOwnerConfirmation(reading);

  const apply = async () => {
    if (!reading || !reading.usable || busy) return;
    const applied = appliedLabels(rows);
    if (hasPatch) onApply(patch);
    let pdf: Outcome['pdf'] = 'not_stored';
    let pdfError: string | undefined;
    if (canStore && file) {
      try {
        await upload.mutateAsync({ customerId, document: 'taxId', file });
        pdf = 'stored';
      } catch (err) {
        pdf = 'failed';
        pdfError = treasuryErrorMessage(err, 'No se pudo guardar el PDF');
      }
    }
    if (applied.length > 0) {
      toast.success(`Datos copiados de la constancia: ${joinLabels(applied)}. Revisa y presiona Guardar.`);
    }
    if (pdf === 'stored') toast.success('La constancia quedó en su expediente, pendiente de validar.');
    if (pdf === 'failed') {
      toast.warning(`El PDF no se pudo guardar en su expediente: ${pdfError}`, { duration: 10000 });
    }
    setOutcome({ applied, pdf, pdfError });
  };

  const applyLabel =
    hasPatch && canStore
      ? 'Usar estos datos y guardar el PDF'
      : hasPatch
        ? 'Usar estos datos'
        : 'Guardar el PDF en su expediente';

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4" aria-label="Leer su Constancia de Situación Fiscal">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Leer su Constancia de Situación Fiscal</h3>
      <p className="mb-3 text-sm text-gray-600">
        Sube el PDF de la constancia y el sistema llena el nombre, el RFC, la CURP y el código postal. Tú revisas y guardas.
      </p>

      {!outcome && (
        <FileUpload
          label=""
          name="tax-certificate-read"
          accept="application/pdf"
          maxSizeMB={TAX_CERTIFICATE_MAX_MB}
          onChange={pick}
          disabled={disabled || busy}
          resetKey={resetKey}
          hideStatus
          texts={{
            dropHint: 'Arrastra aquí el PDF de la constancia',
            selectFile: 'Elegir el PDF',
            allowedHint: 'Solo PDF, tal como lo entrega el SAT (máx. {max} MB)',
            errorType: 'Sube la constancia en PDF, tal como la entrega el SAT.',
            errorTooLarge: 'El archivo pesa más de {max} MB.',
          }}
        />
      )}

      {read.isPending && (
        <p className="mt-3 flex items-center gap-2 text-sm text-gray-700" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Leyendo la constancia… tarda unos segundos.
        </p>
      )}

      {read.isError && !read.isPending && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          <p>{readerErrorMessage(read.error)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {file && (
              <Button type="button" variant="outline" size="sm" onClick={() => read.mutate({ customerId, file })} disabled={disabled}>
                Intentar de nuevo
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={reset}>
              Elegir otro archivo
            </Button>
          </div>
        </div>
      )}

      {reading && !reading.recognized && !outcome && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          <p className="flex items-start gap-1.5 font-medium">
            <XCircleIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            {reading.problems[0] ?? 'Este archivo no es una Constancia de Situación Fiscal del SAT.'}
          </p>
          {reading.notes && <p className="mt-1 pl-6">{reading.notes}</p>}
          <p className="mt-1 pl-6">No se llenó ni se guardó nada.</p>
          <Button type="button" variant="outline" size="sm" className="mt-2 ml-6" onClick={reset}>
            Elegir otro archivo
          </Button>
        </div>
      )}

      {reading && reading.recognized && reading.data && !outcome && (
        <div className="mt-3 space-y-3">
          <p className="flex items-start gap-1.5 text-sm font-medium text-emerald-800">
            <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <span>
              Sí es una Constancia de Situación Fiscal.
              {issuedLabel(reading.data.issueDate, reading.checks?.issuedDaysAgo) && (
                <span className="block font-normal text-gray-600">
                  Emitida el {issuedLabel(reading.data.issueDate, reading.checks?.issuedDaysAgo)}
                </span>
              )}
            </span>
          </p>

          {reading.problems.length > 0 && (
            <ul className="list-disc space-y-1 rounded-lg border border-red-200 bg-red-50 py-3 pl-8 pr-3 text-sm text-red-900">
              {reading.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}

          {(reading.warnings.length > 0 || isCompanyCertificate(reading.data)) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="mb-1 flex items-center gap-1.5 font-medium">
                <ExclamationTriangleIcon className="h-5 w-5" aria-hidden />
                Revisa antes de usarla
              </p>
              <ul className="list-disc space-y-1 pl-6">
                {isCompanyCertificate(reading.data) && (
                  <li>Es la constancia de una empresa: el recibo de nómina sale a nombre de una persona, así que no se llenan los datos del recibo.</li>
                )}
                {reading.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          <dl className="divide-y divide-gray-100 rounded-lg border border-gray-200 px-3">
            {rows.map((row) => {
              const note = rowNote(row);
              return (
                <div key={row.field} className="flex items-start justify-between gap-4 py-2 text-sm">
                  <dt className="shrink-0 text-gray-500">{row.label}</dt>
                  <dd className="min-w-0 text-right">
                    <span className={`block break-words font-medium text-gray-900 ${row.field === 'name' ? '' : 'font-mono'}`}>
                      {row.value || <span className="font-sans font-normal italic text-gray-400">No se leyó</span>}
                    </span>
                    {note.text && <span className={`block break-words text-xs ${note.tone}`}>{note.text}</span>}
                  </dd>
                </div>
              );
            })}
          </dl>

          <dl className="space-y-1 text-xs text-gray-600">
            {reading.data.regimes.length > 0 && (
              <div>
                <dt className="inline font-medium text-gray-700">{reading.data.regimes.length === 1 ? 'Régimen: ' : 'Regímenes: '}</dt>
                <dd className="inline">{reading.data.regimes.map((r) => (r.code ? `${r.code} · ${r.name}` : r.name)).join('; ')}</dd>
              </div>
            )}
            {reading.data.taxpayerStatus && (
              <div>
                <dt className="inline font-medium text-gray-700">Estatus en el SAT: </dt>
                <dd className="inline">{reading.data.taxpayerStatus}</dd>
              </div>
            )}
            {reading.data.address && (
              <div>
                <dt className="inline font-medium text-gray-700">Domicilio fiscal: </dt>
                <dd className="inline break-words">{reading.data.address}</dd>
              </div>
            )}
          </dl>

          {reading.usable ? (
            <>
              <p className="text-xs text-gray-600">{evidenceNote(reading.evidence)}</p>

              {mustConfirm && (hasPatch || canStore) && (
                <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <Checkbox
                    checked={ownerConfirmed}
                    onCheckedChange={(v) => setOwnerConfirmed(v === true)}
                    aria-label="Confirmo que la constancia es de este distribuidor"
                    className="mt-0.5"
                  />
                  <span>Ya la revisé: sí es la constancia de este distribuidor.</span>
                </label>
              )}

              {!hasPatch && !canStore && <p className="text-sm text-gray-700">El formulario ya tiene estos mismos datos: no hay nada que copiar.</p>}

              <div className="flex flex-wrap gap-2">
                {(hasPatch || canStore) && (
                  <Button type="button" onClick={() => void apply()} disabled={disabled || busy || (mustConfirm && !ownerConfirmed)}>
                    {upload.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                    {upload.isPending ? 'Guardando el PDF…' : applyLabel}
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={reset} disabled={busy}>
                  {hasPatch || canStore ? 'Descartar' : 'Leer otra constancia'}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-gray-700">Con esta lectura no se llena el formulario: captura los datos a mano o sube un PDF más claro.</p>
              <Button type="button" variant="outline" size="sm" onClick={reset}>
                Elegir otro archivo
              </Button>
            </div>
          )}
        </div>
      )}

      {outcome && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p className="flex items-center gap-1.5 font-medium">
            <CheckCircleIcon className="h-5 w-5" aria-hidden />
            Constancia leída
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-6">
            {outcome.applied.length > 0 && (
              <li>
                Se copió al formulario: {joinLabels(outcome.applied)}. <span className="font-medium">Falta presionar Guardar.</span>
              </li>
            )}
            {outcome.pdf === 'stored' && <li>El PDF quedó en su expediente como su constancia, pendiente de validar.</li>}
            {outcome.pdf === 'failed' && (
              <li className="text-amber-900">
                El PDF no se guardó en su expediente ({outcome.pdfError}). Puedes subirlo desde Validación de datos.
              </li>
            )}
            {outcome.pdf === 'not_stored' && reading && <li>{evidenceNote(reading.evidence)}</li>}
          </ul>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={reset} disabled={busy}>
            Leer otra constancia
          </Button>
        </div>
      )}
    </section>
  );
}

export default TaxCertificateReader;
