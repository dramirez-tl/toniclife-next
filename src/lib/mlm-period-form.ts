// mlm-period-form.ts - Qué viaja al API desde el formulario de Periodos MLM.

import type { CreatePeriodDto, UpdatePeriodDto } from '@/types/mlm-periods';

/**
 * Cuerpo para EDITAR un periodo (PUT /mlm/periods/:id).
 *
 * El API solo acepta nombre y fechas: el código de un periodo no se cambia y,
 * si viaja en la petición, la rechaza completa ("property code should not
 * exist"). El formulario comparte estado con el de alta, que sí lleva código,
 * así que aquí se deja fuera.
 */
export function toUpdatePeriodDto(form: CreatePeriodDto): UpdatePeriodDto {
  return {
    name: form.name.trim(),
    startDate: form.startDate,
    endDate: form.endDate,
  };
}
