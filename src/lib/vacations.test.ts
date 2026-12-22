import { describe, expect, it } from 'vitest';
import {
  balanceFormResult,
  businessDateOf,
  chargeablePeriods,
  daysLabel,
  formDays,
  formReturnNote,
  formShortDate,
  formSlashDate,
  formUpper,
  initialBalanceForm,
  longDate,
  missingOfficialHolidays,
  officialHolidays,
  parseDays,
  periodOptionLabel,
  ruleDaysFor,
  ruleRangeLabel,
  rulesFromRows,
  rulesToRows,
  sameRules,
  seniorityLabel,
  skippedLabel,
  vacationFormError,
  vacationFormData,
  workDaysLabel,
  type VacationFormState,
} from './vacations';
import type {
  VacationPeriod,
  VacationPrintData,
  VacationQuote,
  VacationRule,
} from '@/types/hr';

const period = (over: Partial<VacationPeriod> = {}): VacationPeriod => ({
  periodYear: 2027,
  label: '2027-2028',
  startDate: '2027-01-14',
  endDate: '2028-01-13',
  yearsOfService: 8,
  status: 'next',
  ruleDays: 22,
  stored: false,
  balanceId: null,
  entitledDays: 22,
  additionalDays: 0,
  openingUsedDays: 0,
  requestDays: 0,
  pendingRequestDays: 0,
  usedDays: 0,
  availableDays: 22,
  notes: null,
  ...over,
});

const quote = (over: Partial<VacationQuote> = {}): VacationQuote => ({
  startDate: '2026-12-14',
  endDate: '2026-12-18',
  days: 5,
  calendarDays: 5,
  dates: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'],
  skipped: [],
  returnDate: '2026-12-19',
  basis: 'schedule',
  holidaysMissing: false,
  conflict: null,
  ...over,
});

const form = (over: Partial<VacationFormState> = {}): VacationFormState => ({
  startDate: '2026-12-14',
  endDate: '2026-12-18',
  periodYear: '2027',
  days: '',
  returnDate: '',
  approved: true,
  authorizedByName: '',
  comments: '',
  ...over,
});

describe('el formato de papel', () => {
  it('escribe las fechas y los días como la constancia firmada', () => {
    // Los datos del formato que mandó Sistemas (9-dic-2026).
    expect(formShortDate('2019-01-14')).toBe('14-ene-19');
    expect(formShortDate('2026-08-14')).toBe('14-ago-26');
    expect(formSlashDate('2026-12-14')).toBe('14/12/2026');
    expect(formSlashDate('2026-12-18')).toBe('18/12/2026');
    expect(formDays(5)).toBe('05 DIAS');
    expect(formDays(17)).toBe('17 DIAS');
    expect(formReturnNote('2026-12-19')).toBe(
      'REGRESANDO A LABORAR EL DIA SABADO 19 DE DICIEMBRE DE 2026.',
    );
  });

  it('un día va en singular y los medios días sin relleno', () => {
    expect(formDays(1)).toBe('01 DIA');
    expect(formDays(2.5)).toBe('2.5 DIAS');
    expect(formDays(0)).toBe('00 DIAS');
  });

  it('no se rompe con fechas vacías', () => {
    expect(formShortDate(null)).toBe('');
    expect(formSlashDate('')).toBe('');
    expect(formReturnNote(undefined)).toBe('');
    expect(longDate('no es fecha')).toBe('');
  });

  it('pasa a mayúsculas sin acentos y conserva la Ñ', () => {
    expect(formUpper('  Almacén de   producto terminado ')).toBe('ALMACEN DE PRODUCTO TERMINADO');
    expect(formUpper('Muñoz Peña José')).toBe('MUÑOZ PEÑA JOSE');
    expect(formUpper(null)).toBe('');
  });

  it('el día de la semana no depende de la zona del navegador', () => {
    expect(longDate('2026-12-19')).toBe('sábado 19 de diciembre de 2026');
    expect(longDate('2027-03-01')).toBe('lunes 1 de marzo de 2027');
  });

  it('la fecha de solicitud es el día en hora Centro, no en UTC', () => {
    // 9-dic 20:30 hora Centro = 10-dic 02:30 UTC.
    expect(businessDateOf('2026-12-10T02:30:00.000Z')).toBe('2026-12-09');
    expect(businessDateOf('')).toBe('');
    expect(businessDateOf('nada')).toBe('');
  });
});

describe('datos del formato', () => {
  const print: VacationPrintData = {
    employer: 'TONIC WORLD S.A. DE C.V.',
    request: {
      id: 'r1',
      number: 'VAC-2026-000012',
      employeeId: 'e1',
      employeeNumber: 'E-0092',
      noiNumber: '92',
      employeeName: 'Mariana Prueba Ejemplo',
      departmentName: 'Almacén de producto terminado',
      balanceId: 'b1',
      periodYear: 2027,
      periodLabel: '2027-2028',
      startDate: '2026-12-14',
      endDate: '2026-12-18',
      days: 5,
      calendarDays: 5,
      returnDate: '2026-12-19',
      status: 'approved',
      comments: 'Adelanta cinco días',
      authorizedByName: null,
      createdAt: '2026-08-15T01:10:00.000Z',
      requestedByName: null,
      approvedAt: null,
      approvedByName: null,
      rejectedAt: null,
      rejectedByName: null,
      rejectionReason: null,
      cancelledAt: null,
      cancelledByName: null,
      cancellationReason: null,
    },
    employee: {
      id: 'e1',
      formName: 'Prueba Ejemplo Mariana',
      name: 'Mariana Prueba Ejemplo',
      number: '92',
      hireDate: '2019-01-14',
      departmentName: 'Almacén de producto terminado',
      jobPositionName: 'Ayudante en general',
      branchName: 'Corporativo',
      supervisorName: null,
    },
    period: { label: '2027-2028', entitledDays: 22, additionalDays: 0, remainingDays: 17 },
  };
  const extras = {
    division: ' Corporativo ',
    residence: 'Irapuato, Guanajuato',
    employeeType: 'confianza' as const,
    requestDate: '',
    copies: 1 as const,
  };

  it('junta el expediente, la solicitud y lo que se captura al imprimir', () => {
    expect(vacationFormData(print, extras)).toEqual({
      employeeName: 'PRUEBA EJEMPLO MARIANA',
      employeeType: 'confianza',
      employeeNumber: '92',
      hireDate: '2019-01-14',
      // 14-ago 19:10 hora Centro: la fecha de negocio, no la de UTC.
      requestDate: '2026-08-14',
      division: 'Corporativo',
      department: 'Almacén de producto terminado',
      jobPosition: 'Ayudante en general',
      residence: 'Irapuato, Guanajuato',
      startDate: '2026-12-14',
      endDate: '2026-12-18',
      days: 5,
      periodLabel: '2027-2028',
      remainingDays: 17,
      returnDate: '2026-12-19',
      employer: 'TONIC WORLD S.A. DE C.V.',
      folio: 'VAC-2026-000012',
      observations: 'Adelanta cinco días',
      copies: 1,
    });
  });

  it('respeta la fecha de solicitud que escriba RRHH', () => {
    expect(vacationFormData(print, { ...extras, requestDate: '2026-08-10' }).requestDate).toBe(
      '2026-08-10',
    );
  });

  it('sin saldo ligado deja en blanco los días pendientes', () => {
    const data = vacationFormData(
      {
        ...print,
        period: null,
        request: { ...print.request, periodLabel: null },
        employee: { ...print.employee, formName: null, number: null },
      },
      { ...extras, employeeType: null },
    );
    expect(data).toMatchObject({
      employeeName: 'MARIANA PRUEBA EJEMPLO',
      employeeNumber: '',
      periodLabel: '',
      remainingDays: null,
      employeeType: null,
    });
  });
});

describe('textos', () => {
  it('días y antigüedad', () => {
    expect(daysLabel(1)).toBe('1 día');
    expect(daysLabel(5)).toBe('5 días');
    expect(daysLabel(2.5)).toBe('2.5 días');
    expect(daysLabel(0)).toBe('0 días');
    expect(seniorityLabel(null)).toBe('Sin fecha de ingreso');
    expect(seniorityLabel(0)).toBe('Menos de un año');
    expect(seniorityLabel(1)).toBe('1 año cumplido');
    expect(seniorityLabel(7)).toBe('7 años cumplidos');
  });

  it('dice los días que trabaja', () => {
    expect(workDaysLabel([1, 2, 3, 4, 5, 6])).toBe('lunes a sábado');
    expect(workDaysLabel([5, 1, 2, 3, 4])).toBe('lunes a viernes');
    expect(workDaysLabel([1, 3, 5])).toBe('lunes, miércoles y viernes');
    expect(workDaysLabel([6, 7])).toBe('sábado y domingo');
    expect(workDaysLabel([2])).toBe('martes');
    expect(workDaysLabel(null)).toBe('sin horario asignado (se cuenta de lunes a sábado)');
    expect(workDaysLabel([])).toBe('sin horario asignado (se cuenta de lunes a sábado)');
  });

  it('lee los días capturados con punto o coma', () => {
    expect(parseDays('12')).toBe(12);
    expect(parseDays(' 2.5 ')).toBe(2.5);
    expect(parseDays('2,5')).toBe(2.5);
    expect(parseDays('0')).toBe(0);
    expect(parseDays('')).toBeNull();
    expect(parseDays('-3')).toBeNull();
    expect(parseDays('2.55')).toBeNull();
    expect(parseDays('doce')).toBeNull();
  });
});

describe('saldo de un periodo', () => {
  it('abre con la propuesta de la tabla si aún no hay saldo', () => {
    expect(initialBalanceForm(period({ ruleDays: 22, entitledDays: 22 }))).toEqual({
      entitledDays: '22',
      additionalDays: '',
      remainingDays: '22',
      notes: '',
    });
  });

  it('abre con lo guardado si ya está confirmado: el total y lo que le queda', () => {
    expect(
      initialBalanceForm(
        period({
          stored: true,
          ruleDays: 22,
          entitledDays: 20,
          additionalDays: 2,
          openingUsedDays: 7.5,
          requestDays: 4,
          usedDays: 11.5,
          availableDays: 10.5,
          notes: 'Convenio',
        }),
      ),
    ).toEqual({
      entitledDays: '20',
      additionalDays: '2',
      remainingDays: '10.5',
      notes: 'Convenio',
    });
  });

  it('calcula lo tomado antes del sistema a partir del total y de lo que le queda', () => {
    expect(
      balanceFormResult({ entitledDays: '22', additionalDays: '', remainingDays: '17', notes: '' }),
    ).toMatchObject({
      error: null,
      entitledDays: 22,
      totalDays: 22,
      openingUsedDays: 5,
      availableDays: 17,
    });
    expect(
      balanceFormResult(
        { entitledDays: '22', additionalDays: '2', remainingDays: '14.5', notes: '' },
        5,
      ),
    ).toMatchObject({
      error: null,
      totalDays: 24,
      requestDays: 5,
      openingUsedDays: 4.5,
      availableDays: 14.5,
    });
  });

  it('no cuenta dos veces las vacaciones ya registradas en el sistema', () => {
    // 28 del periodo, 14 ya registrados aquí y le quedan 7: antes había tomado 7, no 21.
    expect(
      balanceFormResult(
        { entitledDays: '28', additionalDays: '', remainingDays: '7', notes: '' },
        14,
      ),
    ).toMatchObject({ error: null, openingUsedDays: 7, availableDays: 7 });
    // 16 del periodo, 4 registrados aquí y le quedan 4: antes había tomado 8.
    expect(
      balanceFormResult({ entitledDays: '16', additionalDays: '', remainingDays: '4', notes: '' }, 4),
    ).toMatchObject({ error: null, openingUsedDays: 8, availableDays: 4 });
    // Nada tomado antes: todo lo usado está registrado aquí.
    expect(
      balanceFormResult({ entitledDays: '16', additionalDays: '', remainingDays: '12', notes: '' }, 4),
    ).toMatchObject({ error: null, openingUsedDays: 0 });
  });

  it('no deja que le queden más días de los que caben', () => {
    const over = balanceFormResult({
      entitledDays: '12',
      additionalDays: '',
      remainingDays: '13',
      notes: '',
    });
    expect(over.error).toBe(
      'No le pueden quedar más días (13 días) que el total del periodo (12 días).',
    );
    expect(over.incomplete).toBe(false);
    expect(
      balanceFormResult({ entitledDays: '12', additionalDays: '', remainingDays: '10', notes: '' }, 5)
        .error,
    ).toBe(
      'No le pueden quedar 10 días: de los 12 días del periodo ya tiene 5 días registrados en el sistema, así que le quedan 7 días como máximo.',
    );
    expect(
      balanceFormResult({ entitledDays: '4', additionalDays: '', remainingDays: '0', notes: '' }, 5)
        .error,
    ).toContain('no puede ser menor que los 5 días que ya tiene registrados');
  });

  it('pide números válidos', () => {
    const empty = balanceFormResult({
      entitledDays: '',
      additionalDays: '',
      remainingDays: '',
      notes: '',
    });
    expect(empty.error).toContain('Escribe el total de días del periodo');
    expect(empty.incomplete).toBe(true);
    expect(
      balanceFormResult({ entitledDays: '12', additionalDays: 'dos', remainingDays: '3', notes: '' })
        .error,
    ).toContain('adicionales');
    const noRemaining = balanceFormResult({
      entitledDays: '12',
      additionalDays: '',
      remainingDays: '',
      notes: '',
    });
    expect(noRemaining.error).toContain('cuántos días le quedan por disfrutar');
    expect(noRemaining.incomplete).toBe(true);
    expect(
      balanceFormResult({ entitledDays: '121', additionalDays: '', remainingDays: '3', notes: '' })
        .error,
    ).toContain('120');
    expect(
      balanceFormResult({ entitledDays: '12', additionalDays: '', remainingDays: '2.3', notes: '' })
        .error,
    ).toContain('enteros o medios días');
  });
});

describe('registrar vacaciones', () => {
  it('ofrece el vigente, el siguiente y los anteriores que aún tienen días', () => {
    const periods = [
      period({ periodYear: 2027, status: 'next' }),
      period({ periodYear: 2026, status: 'current', label: '2026-2027' }),
      period({ periodYear: 2025, status: 'past', stored: true, availableDays: 3 }),
      period({ periodYear: 2024, status: 'past', stored: true, availableDays: 0 }),
      period({ periodYear: 2023, status: 'past', stored: false }),
    ];
    expect(chargeablePeriods(periods).map((p) => p.periodYear)).toEqual([2025, 2026, 2027]);
  });

  it('describe cada periodo en el selector', () => {
    expect(periodOptionLabel(period())).toBe(
      '2027-2028 · siguiente, adelantadas · saldo por confirmar',
    );
    expect(
      periodOptionLabel(
        period({ label: '2026-2027', status: 'current', stored: true, availableDays: 9 }),
      ),
    ).toBe('2026-2027 · vigente · quedan 9 días');
    expect(
      periodOptionLabel(period({ label: '2025-2026', status: 'past', stored: true, availableDays: 1 })),
    ).toBe('2025-2026 · anterior · quedan 1 día');
  });

  it('dice qué días no cuentan', () => {
    expect(skippedLabel(quote())).toBe('');
    expect(
      skippedLabel(
        quote({
          skipped: [
            { date: '2026-12-20', reason: 'rest', name: null },
            { date: '2026-12-25', reason: 'holiday', name: 'Navidad' },
          ],
        }),
      ),
    ).toBe('No cuentan: domingo 20 (descanso), viernes 25 (Navidad).');
    expect(
      skippedLabel(quote({ skipped: [{ date: '2026-12-20', reason: 'rest', name: null }] })),
    ).toBe('No cuenta: domingo 20 (descanso).');
  });

  it('el caso del formato se puede guardar', () => {
    expect(
      vacationFormError({
        form: form(),
        quote: quote(),
        period: period(),
        available: 22,
        balanceError: null,
      }),
    ).toBeNull();
  });

  it('avisa lo que falta, en orden', () => {
    const base = { quote: quote(), period: period(), available: 22, balanceError: null };
    expect(vacationFormError({ ...base, form: form({ endDate: '' }) })).toContain('Elige el primer');
    expect(vacationFormError({ ...base, form: form({ endDate: '2026-12-10' }) })).toContain(
      'no puede ser antes',
    );
    expect(vacationFormError({ ...base, quote: null, form: form() })).toContain('Espera');
    expect(
      vacationFormError({
        ...base,
        form: form(),
        quote: quote({ conflict: { code: 'VACATION_OVERLAP', message: 'Ya están en VAC-1' } }),
      }),
    ).toBe('Ya están en VAC-1');
    expect(vacationFormError({ ...base, form: form(), period: null })).toContain('qué periodo');
    expect(vacationFormError({ ...base, form: form(), balanceError: 'Saldo mal' })).toBe(
      'Saldo mal',
    );
  });

  it('valida el ajuste de días y el regreso', () => {
    const base = { quote: quote(), period: period(), available: 22, balanceError: null };
    expect(vacationFormError({ ...base, form: form({ days: '4' }) })).toBeNull();
    expect(vacationFormError({ ...base, form: form({ days: '0' }) })).toContain('número entero');
    expect(vacationFormError({ ...base, form: form({ days: '2.5' }) })).toContain('número entero');
    expect(vacationFormError({ ...base, form: form({ days: '6' }) })).toContain('más días (6)');
    expect(vacationFormError({ ...base, form: form({ returnDate: '2026-12-18' }) })).toContain(
      'después del último día',
    );
    expect(vacationFormError({ ...base, form: form({ returnDate: '2026-12-21' }) })).toBeNull();
  });

  it('sin días laborables no hay nada que registrar', () => {
    expect(
      vacationFormError({
        form: form({ startDate: '2026-12-20', endDate: '2026-12-20' }),
        quote: quote({ days: 0, calendarDays: 1, dates: [] }),
        period: period(),
        available: 22,
        balanceError: null,
      }),
    ).toContain('ningún día laborable');
  });

  it('el saldo solo frena lo que queda autorizado', () => {
    const base = { quote: quote(), period: period(), available: 3, balanceError: null };
    expect(vacationFormError({ ...base, form: form() })).toBe(
      'No alcanza el saldo del periodo 2027-2028: quedan 3 días y se piden 5 días.',
    );
    // Pendiente de firma no descuenta todavía: se puede capturar.
    expect(vacationFormError({ ...base, form: form({ approved: false }) })).toBeNull();
  });
});

describe('tabla de antigüedad', () => {
  const LFT: VacationRule[] = [
    { yearsFrom: 1, yearsTo: 1, days: 12 },
    { yearsFrom: 2, yearsTo: 2, days: 14 },
    { yearsFrom: 3, yearsTo: 5, days: 16 },
    { yearsFrom: 6, yearsTo: 10, days: 22 },
  ];

  it('rotula los renglones', () => {
    expect(ruleRangeLabel({ yearsFrom: 1, yearsTo: 1 })).toBe('1 año');
    expect(ruleRangeLabel({ yearsFrom: 2, yearsTo: 2 })).toBe('2 años');
    expect(ruleRangeLabel({ yearsFrom: 6, yearsTo: 10 })).toBe('6 a 10 años');
  });

  it('busca los días de una antigüedad', () => {
    expect(ruleDaysFor(1, LFT)).toBe(12);
    expect(ruleDaysFor(8, LFT)).toBe(22);
    expect(ruleDaysFor(0, LFT)).toBe(0);
    expect(ruleDaysFor(11, LFT)).toBe(0);
  });

  it('ida y vuelta: lo que se edita vuelve a ser la misma tabla', () => {
    const rows = rulesToRows(LFT);
    expect(rows).toEqual([
      { yearsTo: '1', days: '12' },
      { yearsTo: '2', days: '14' },
      { yearsTo: '5', days: '16' },
      { yearsTo: '10', days: '22' },
    ]);
    const result = rulesFromRows(rows);
    expect(result.error).toBeNull();
    expect(sameRules(result.rules, LFT)).toBe(true);
  });

  it('cada renglón empieza donde terminó el anterior: no hay huecos', () => {
    expect(
      rulesFromRows([
        { yearsTo: '3', days: '12' },
        { yearsTo: '10', days: '20' },
      ]).rules,
    ).toEqual([
      { yearsFrom: 1, yearsTo: 3, days: 12 },
      { yearsFrom: 4, yearsTo: 10, days: 20 },
    ]);
  });

  it('rechaza renglones que retroceden, días fuera de rango y tablas que bajan', () => {
    expect(rulesFromRows([]).error).toContain('al menos un renglón');
    expect(
      rulesFromRows([
        { yearsTo: '5', days: '12' },
        { yearsTo: '5', days: '14' },
      ]).error,
    ).toBe('Renglón 2: «hasta» debe ser un año entre 6 y 80.');
    expect(rulesFromRows([{ yearsTo: '5', days: '0' }]).error).toContain('de 1 a 60');
    expect(rulesFromRows([{ yearsTo: 'x', days: '12' }]).error).toContain('Renglón 1');
    expect(
      rulesFromRows([
        { yearsTo: '5', days: '16' },
        { yearsTo: '10', days: '14' },
      ]).error,
    ).toContain('no pueden tocar menos días');
  });

  it('detecta si la tabla cambió', () => {
    expect(sameRules(LFT, LFT.slice())).toBe(true);
    expect(sameRules(LFT, LFT.slice(0, 3))).toBe(false);
    expect(sameRules(LFT, [...LFT.slice(0, 3), { yearsFrom: 6, yearsTo: 10, days: 24 }])).toBe(
      false,
    );
  });
});

describe('festivos de ley', () => {
  it('2027: los siete descansos obligatorios', () => {
    expect(officialHolidays(2027)).toEqual([
      { date: '2027-01-01', name: 'Año Nuevo' },
      { date: '2027-02-01', name: 'Día de la Constitución' },
      { date: '2027-03-15', name: 'Natalicio de Benito Juárez' },
      { date: '2027-05-01', name: 'Día del Trabajo' },
      { date: '2027-09-16', name: 'Día de la Independencia' },
      { date: '2027-11-15', name: 'Día de la Revolución' },
      { date: '2027-12-25', name: 'Navidad' },
    ]);
  });

  it('2026: lunes que se recorren', () => {
    const dates = officialHolidays(2026).map((h) => h.date);
    expect(dates).toContain('2026-02-02');
    expect(dates).toContain('2026-03-16');
    expect(dates).toContain('2026-11-16');
  });

  it('el 1 de octubre solo en año de cambio de gobierno', () => {
    expect(officialHolidays(2030).map((h) => h.date)).toContain('2030-10-01');
    expect(officialHolidays(2024).map((h) => h.date)).toContain('2024-10-01');
    expect(officialHolidays(2027).map((h) => h.date)).not.toContain('2027-10-01');
    expect(officialHolidays(2029).map((h) => h.date)).not.toContain('2029-10-01');
  });

  it('propone solo los futuros que faltan', () => {
    const missing = missingOfficialHolidays(
      2027,
      [
        { date: '2027-02-01', recurring: false },
        // Uno que se repite cada año cubre su día en cualquier año.
        { date: '2025-12-25', recurring: true },
      ],
      '2027-03-20',
    );
    expect(missing.map((h) => h.date)).toEqual(['2027-05-01', '2027-09-16', '2027-11-15']);
  });

  it('un año ya pasado no propone nada', () => {
    expect(missingOfficialHolidays(2025, [], '2026-12-09')).toEqual([]);
  });
});
