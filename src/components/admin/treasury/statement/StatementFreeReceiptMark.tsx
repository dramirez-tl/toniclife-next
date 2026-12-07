'use client';

// StatementFreeReceiptMark — marca «Cubierto por recibo libre» de un renglón del estado de cuenta
// (una comisión, una semana de bonos o un adeudo manual). Lleva, dentro de la misma pantalla, al
// renglón de ese recibo en «Recibos libres»: lo centra y le pasa el foco, que es lo que lo resalta.
//
// No cambia la dirección de la página (sin `#…` ni un paso más en «Atrás»): la ficha guarda su
// pestaña en la URL y no hace falta moverla para bajar unos renglones.

import type { MouseEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { freeReceiptAnchorId } from '@/lib/treasury/statement-movements';

export function StatementFreeReceiptMark({ receiptId, className }: { receiptId: string; className?: string }) {
  const targetId = freeReceiptAnchorId(receiptId);

  const goToReceipt = (event: MouseEvent<HTMLAnchorElement>) => {
    const row = document.getElementById(targetId);
    // Si el renglón no está en pantalla, el enlace se comporta como un ancla normal.
    if (!row) return;
    event.preventDefault();
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  };

  return (
    <a
      href={`#${targetId}`}
      onClick={goToReceipt}
      className={`inline-block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className ?? ''}`}
      title="Ver el recibo libre que lo cubre (más abajo, en «Recibos libres»)"
      data-testid="statement-free-receipt-mark"
    >
      <Badge variant="info" className="hover:underline">
        Cubierto por recibo libre
      </Badge>
    </a>
  );
}

export default StatementFreeReceiptMark;
