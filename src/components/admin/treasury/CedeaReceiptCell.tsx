'use client';

// CedeaReceiptCell — columna «Pago y recibo» de Tesorería › CEDEAS (30-nov-2026):
// el depósito registrado del bono de la CEDEA y su recibo de nómina. Solo los
// contratos ASIMILADOS en pesos llevan recibo; los demás dicen por qué no.

import { Button } from '@/components/ui/button';
import {
  canRevertCedeaPayment,
  canStampCedeaReceipt,
  cedeaNoReceiptReason,
  cedeaReceiptBucket,
  cedeaStampLabel,
} from '@/lib/treasury/cedea-receipts';
import type { CedeaBranchEarnings, CedeaReceiptRow } from '@/types/cedea';
import { formatDateOnly, formatMoney } from './treasury-format';

interface CedeaReceiptCellProps {
  branch: CedeaBranchEarnings;
  /** Pago registrado de esta CEDEA en el periodo; null = sin registrar. */
  row: CedeaReceiptRow | null;
  /** false = falta aplicar la migración 224. */
  ready: boolean;
  periodClosed: boolean;
  /** Puede registrar, revertir y timbrar (commissions:validate). */
  canValidate: boolean;
  busy: boolean;
  onRegister: () => void;
  onStamp: () => void;
  /** Abre el panel para completar o corregir los datos con que sale el recibo. */
  onComplete: () => void;
  onRevert: () => void;
  onDownload: (ext: 'pdf' | 'xml') => void;
}

const link = 'text-xs font-medium text-[#3E667D] hover:underline disabled:opacity-50';

function Pill({ tone, text, title }: { tone: 'green' | 'blue' | 'red' | 'amber'; text: string; title?: string }) {
  const cls = {
    green: 'bg-green-50 text-green-700 ring-green-600/20',
    blue: 'bg-blue-50 text-blue-700 ring-blue-600/20',
    red: 'bg-red-50 text-red-700 ring-red-600/20',
    amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  }[tone];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`} title={title}>
      {text}
    </span>
  );
}

/** Texto corto de por qué la CEDEA no lleva recibo (el detalle va en el title). */
function noReceiptLabel(branch: CedeaBranchEarnings): string {
  if (!branch.contract) return '—';
  const regime = (branch.contract.taxRegimeCode ?? '').trim().toUpperCase();
  if (!regime) return '—';
  if (regime === 'SIN_IMPUESTO') return 'Sin comprobante';
  if (regime === 'ASIMILADOS') return 'Solo en pesos';
  return 'Emite su factura';
}

export function CedeaReceiptCell({
  branch,
  row,
  ready,
  periodClosed,
  canValidate,
  busy,
  onRegister,
  onStamp,
  onComplete,
  onRevert,
  onDownload,
}: CedeaReceiptCellProps) {
  const reason = cedeaNoReceiptReason(branch);
  if (reason) {
    return (
      <span className="text-xs text-muted-foreground" title={reason}>
        {noReceiptLabel(branch)}
      </span>
    );
  }
  if (!ready) {
    return (
      <span className="text-xs text-muted-foreground" title="Falta aplicar la migración 224 para registrar pagos y timbrar">
        —
      </span>
    );
  }
  if (!row) {
    if (!periodClosed) return <span className="text-xs text-muted-foreground">Al cierre del periodo</span>;
    if (!canValidate) return <span className="text-xs text-muted-foreground">Sin pago registrado</span>;
    return (
      <Button variant="outline" size="sm" onClick={onRegister} disabled={busy} title="Registrar lo que se depositó para timbrar su recibo de nómina">
        Registrar pago
      </Button>
    );
  }

  const { payment, voucher } = row;
  const bucket = cedeaReceiptBucket(row);
  const issues = voucher.issues.join(' · ');
  return (
    <div className="space-y-1">
      <p
        className="whitespace-nowrap text-xs text-foreground"
        title={`Bono ${formatMoney(payment.subtotal, 'MXN')} − ISR ${formatMoney(payment.isr, 'MXN')}${payment.reference ? ` · ${payment.reference}` : ''}`}
      >
        Pagado {formatDateOnly(payment.paidAt)} · <strong className="tabular-nums">{formatMoney(payment.total, 'MXN')}</strong>
      </p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {bucket === 'stamped' && (
          <>
            <Pill tone="green" text={`Nómina ${voucher.folio ?? (voucher.uuid ? `${voucher.uuid.slice(0, 8)}…` : '')}`.trim()} title={voucher.uuid ?? undefined} />
            <button type="button" onClick={() => onDownload('pdf')} className={link}>
              PDF
            </button>
            <button type="button" onClick={() => onDownload('xml')} className={link}>
              XML
            </button>
          </>
        )}
        {bucket === 'in_progress' && <Pill tone="blue" text="Timbrando…" title="El recibo se está timbrando; actualiza en unos segundos" />}
        {bucket === 'rejected' && <Pill tone="red" text="Rechazado" title={voucher.error ?? undefined} />}
        {bucket === 'ready' && <Pill tone="amber" text="Sin recibo" />}
        {issues && bucket !== 'stamped' && bucket !== 'in_progress' && <Pill tone="red" text="Faltan datos" title={issues} />}
        {canValidate && canStampCedeaReceipt(row) && (
          <button type="button" onClick={onStamp} disabled={busy} className={link}>
            {busy ? 'Timbrando…' : cedeaStampLabel(row)}
          </button>
        )}
        {canValidate && (bucket === 'missing_data' || bucket === 'rejected') && (
          <button type="button" onClick={onComplete} disabled={busy} className={link}>
            {issues ? 'Completar datos' : 'Corregir datos'}
          </button>
        )}
        {canValidate && canRevertCedeaPayment(row) && (
          <button type="button" onClick={onRevert} disabled={busy} className="text-xs text-muted-foreground hover:underline disabled:opacity-50">
            Revertir
          </button>
        )}
      </div>
    </div>
  );
}

export default CedeaReceiptCell;
