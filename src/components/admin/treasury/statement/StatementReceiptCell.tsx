'use client';

// StatementReceiptCell — comprobante de un pago en el estado de cuenta: «Timbrado · folio»,
// «En proceso», «Rechazado» (con el motivo a la vista) o «Sin recibo». Mismas pastillas que
// el resto de Tesorería (CEDEAS, Bono de inscripción). Solo muestra: no timbra ni descarga.

import type { ReceiptView } from '@/lib/treasury/distributor-statement';

const PILL_TONES: Record<Exclude<ReceiptView['tone'], 'none'>, string> = {
  green: 'bg-green-50 text-green-700 ring-green-600/20',
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  gray: 'bg-gray-100 text-gray-600 ring-gray-500/10',
};

export function StatementReceiptCell({ view }: { view: ReceiptView }) {
  if (view.tone === 'none') {
    return (
      <span className="text-xs text-muted-foreground" title={view.title}>
        {view.text}
      </span>
    );
  }
  return (
    <div className="space-y-1">
      <span
        className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${PILL_TONES[view.tone]}`}
        title={view.title}
      >
        {view.text}
      </span>
      {view.detail && <p className="max-w-[20rem] whitespace-normal text-xs text-red-700">{view.detail}</p>}
    </div>
  );
}

export default StatementReceiptCell;
