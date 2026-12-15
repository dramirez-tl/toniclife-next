'use client';

// SuccessionHistory — sucesiones de titular ya aplicadas a este número, con el
// expediente que las sustenta (se abre con un enlace temporal de 15 minutos).

import { toast } from 'sonner';
import { ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSuccessionFileUrl } from '@/hooks/useCustomerSuccession';
import { CDMX_TZ, apiErrorInfo } from '@/lib/api-error';
import type { SuccessionHistoryItem } from '@/types/customer-succession';

const REASON_LABELS: Record<string, string> = {
  death: 'Defunción del titular',
  other: 'Otro motivo',
};

function appliedOn(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-MX', {
    timeZone: CDMX_TZ,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Fecha sin hora (AAAA-MM-DD) tal cual, sin pasarla por zonas horarias. */
function plainDate(iso: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

interface SuccessionHistoryProps {
  customerId: string;
  items: SuccessionHistoryItem[];
}

export function SuccessionHistory({ customerId, items }: SuccessionHistoryProps) {
  const fileUrl = useSuccessionFileUrl();

  const openFile = async (successionId: string) => {
    // La pestaña se abre en el clic (si se abre después de esperar al servidor,
    // el navegador la bloquea) y se le pone la dirección cuando llega.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const { url } = await fileUrl.mutateAsync({ customerId, successionId });
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    } catch (err) {
      tab?.close();
      toast.error(apiErrorInfo(err, 'No se pudo abrir el expediente').message);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sucesiones aplicadas a este número</CardTitle>
        <CardDescription>
          {items.length === 0
            ? 'Este número no ha cambiado de titular.'
            : 'El historial no se puede modificar. El expediente se abre con un enlace que vence en 15 minutos.'}
        </CardDescription>
      </CardHeader>
      {items.length > 0 && (
        <CardContent>
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const opening = fileUrl.isPending && fileUrl.variables?.successionId === item.id;
              const eventDate = plainDate(item.eventDate);
              return (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0 space-y-1 text-sm">
                    <p className="font-medium text-foreground">
                      {item.previousHolderName || 'Titular anterior'} → {item.newHolderName || 'Titular nuevo'}
                    </p>
                    <p className="text-muted-foreground">
                      {REASON_LABELS[item.reasonCode] ?? item.reasonCode}
                      {eventDate ? ` (${eventDate})` : ''} · recibe: {item.relationship}
                    </p>
                    <p className="break-words text-muted-foreground">{item.reason}</p>
                    <p className="text-xs text-muted-foreground">
                      Aplicada el {appliedOn(item.appliedAt)}
                      {item.appliedBy?.name ? ` por ${item.appliedBy.name}` : ''}
                    </p>
                  </div>
                  {item.hasFile && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void openFile(item.id)}
                      disabled={fileUrl.isPending}
                    >
                      {opening ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : (
                        <ExternalLink className="h-4 w-4" aria-hidden />
                      )}
                      Ver expediente
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

export default SuccessionHistory;
