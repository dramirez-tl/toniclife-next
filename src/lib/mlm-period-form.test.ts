import { describe, expect, it } from 'vitest';
import { toUpdatePeriodDto } from './mlm-period-form';

describe('toUpdatePeriodDto', () => {
  const form = {
    code: '05-2031',
    name: ' MAYO 2031 ',
    startDate: '2031-05-01',
    endDate: '2031-05-30',
  };

  it('no manda el código: el API rechaza la edición si viaja', () => {
    const dto = toUpdatePeriodDto(form);
    expect(Object.keys(dto).sort()).toEqual(['endDate', 'name', 'startDate']);
    expect(dto).not.toHaveProperty('code');
  });

  it('conserva el nombre (sin espacios sobrantes) y las fechas tal cual', () => {
    expect(toUpdatePeriodDto(form)).toEqual({
      name: 'MAYO 2031',
      startDate: '2031-05-01',
      endDate: '2031-05-30',
    });
  });
});
