'use client';

// Piezas que comparten la lista y la ficha del inventario físico de Materia
// Prima: nombres del alcance y del estado, el inventario en captura del almacén
// y los botones para bajar la plantilla de Excel.

import { ArrowDownTrayIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useDownloadRawCountTemplate, useRawCounts } from '@/hooks/useRawMaterials';
import { rawErrorMessage } from '@/lib/raw-materials';
import type { RawCountListRow, RawCountScope, RawCountStatus } from '@/types/raw-materials';
import { Pill } from './RawBits';
import { RAW_BASE } from './RawMaterialsScreen';

export const COUNTS_PATH = `${RAW_BASE}/inventario-fisico`;

export const COUNT_SCOPE_LABELS: Record<RawCountScope, string> = {
  full: 'Completo',
  partial: 'Parcial',
};

/** Qué hace cada alcance al aplicarse, dicho sin vueltas. */
export const COUNT_SCOPE_EFFECT: Record<RawCountScope, string> = {
  full: 'Se contó TODO el almacén. Los lotes con existencia que no aparezcan en el conteo quedarán en CERO.',
  partial: 'Solo se ajustan los lotes que captures; lo demás no se toca.',
};

export const COUNT_STATUS_LABELS: Record<RawCountStatus, string> = {
  draft: 'En captura',
  applied: 'Aplicado',
  cancelled: 'Cancelado',
};

export function CountStatusPill({ status }: { status: RawCountStatus }) {
  const tone = status === 'draft' ? 'info' : status === 'applied' ? 'ok' : 'muted';
  return <Pill tone={tone}>{COUNT_STATUS_LABELS[status]}</Pill>;
}

/**
 * Inventario en captura del almacén (solo puede haber uno: el API rechaza
 * abrir otro). undefined mientras carga; null si no hay.
 */
export function useDraftCount(warehouseId: string): RawCountListRow | null | undefined {
  const { data } = useRawCounts({ warehouseId, status: 'draft', page: 1, limit: 1 });
  if (!data) return undefined;
  return data.items[0] ?? null;
}

/**
 * Botones para bajar la plantilla de Excel del conteo.
 *  - «lotes en existencia»: un renglón por lote que hoy tiene existencia.
 *  - «todo el catálogo»: además un renglón en blanco por cada clave (la que
 *    sirve para el primer inventario; con el almacén vacío el API manda esta
 *    aunque se pida la otra).
 */
export function CountTemplateButtons({ warehouseId, size = 'default' }: { warehouseId: string; size?: 'default' | 'sm' }) {
  const download = useDownloadRawCountTemplate();
  const pendingMode = download.isPending ? download.variables?.mode : null;

  const handle = async (mode: 'lots' | 'catalog') => {
    try {
      await download.mutateAsync({ warehouseId, mode });
      toast.success('Plantilla descargada. Llénala y súbela en el inventario en captura.');
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo descargar la plantilla'));
    }
  };

  const icon = (mode: 'lots' | 'catalog') =>
    pendingMode === mode ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <ArrowDownTrayIcon className="h-4 w-4" />;

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size={size} onClick={() => handle('lots')} disabled={download.isPending}>
        {icon('lots')}
        Plantilla con los lotes en existencia
      </Button>
      <Button type="button" variant="outline" size={size} onClick={() => handle('catalog')} disabled={download.isPending}>
        {icon('catalog')}
        Plantilla con todo el catálogo
      </Button>
    </div>
  );
}
