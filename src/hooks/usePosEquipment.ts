// usePosEquipment.ts - Equipos del POS (Admin › Sistemas › Equipos del POS).

import { useQuery } from '@tanstack/react-query';
import { posEquipmentService } from '@/services/posEquipment.service';

export const posEquipmentKeys = {
  all: ['pos-equipment'] as const,
  list: () => [...posEquipmentKeys.all, 'list'] as const,
};

/** Las cajas con el reporte de su equipo. La caja lo manda cada 3 h; la señal cambia cada minuto. */
export const usePosEquipment = () =>
  useQuery({
    queryKey: posEquipmentKeys.list(),
    queryFn: () => posEquipmentService.getAll(),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchInterval: 2 * 60_000,
  });
