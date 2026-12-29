import { describe, expect, it } from 'vitest';

import { generateVacationFormPdf } from './generate-vacation-form-pdf';
import type { VacationFormData } from './vacations';

// Datos inventados.
const data: VacationFormData = {
  employeeName: 'PRUEBA EJEMPLO MARIANA',
  employeeType: 'confianza',
  employeeNumber: '92',
  hireDate: '2019-01-14',
  requestDate: '2026-12-09',
  division: 'Corporativo',
  department: 'Almacén de producto terminado',
  jobPosition: 'Ayudante en general',
  residence: 'Irapuato, Guanajuato',
  startDate: '2026-12-14',
  endDate: '2026-12-18',
  days: 5,
  periodLabel: '2027-2028',
  remainingDays: 17,
  returnDate: '2026-12-21',
  employer: 'TONIC WORLD S.A. DE C.V.',
  folio: 'VAC-2026-000012',
  observations: 'Adelanta cinco días',
  copies: 1,
};

/** El tamaño de cada hoja del PDF, en puntos (carta = 612 x 792). */
async function sheets(copies: 1 | 2): Promise<{ width: number; height: number }[]> {
  const blob = await generateVacationFormPdf({ ...data, copies });
  const pdf = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  return [...pdf.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((match) => ({
    width: Math.round(Number(match[1])),
    height: Math.round(Number(match[2])),
  }));
}

describe('Solicitud y constancia de vacaciones en PDF', () => {
  it('sale en hoja carta horizontal', async () => {
    expect(await sheets(1)).toEqual([{ width: 792, height: 612 }]);
  });

  it('con dos copias sale una hoja horizontal por copia', async () => {
    expect(await sheets(2)).toEqual([
      { width: 792, height: 612 },
      { width: 792, height: 612 },
    ]);
  });
});
