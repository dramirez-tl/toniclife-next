import { describe, expect, it } from 'vitest';
import type { AttendanceCalendarDay, AttendanceCalendarDayLeave } from '@/types/hr';
import {
  FULFILLMENT_CUTS,
  dayFulfillment,
  dayLunchProgress,
  dayWorkProgress,
  fulfillmentLevel,
  lunchAriaLabel,
  lunchHeadline,
  lunchLegend,
  minutesLabel,
  monthFulfillment,
  scheduledWorkMinutes,
  waivedMinutes,
  workAriaLabel,
  workHeadline,
  workLegend,
} from './day-progress';

/** Un día trabajado con horario 09:00 a 18:30 y 60 min de comida (8 h 30 min de jornada). */
function day(overrides: Partial<AttendanceCalendarDay> = {}): AttendanceCalendarDay {
  return {
    date: '2026-12-09',
    isoWeekday: 3,
    status: 'on_time',
    noneReason: null,
    workDay: true,
    holidayName: null,
    onVacation: false,
    vacationRequestNumber: null,
    leave: null,
    eventsCount: 4,
    branchName: 'Corporativo',
    checkInTime: '09:00',
    breakOutTime: '14:00',
    breakInTime: '15:00',
    checkOutTime: '18:30',
    breakMinutes: 60,
    hoursWorked: 8.5,
    openShift: false,
    expectedCheckIn: '09:00',
    expectedCheckOut: '18:30',
    scheduleBreakMinutes: 60,
    scheduleDayOverride: false,
    lateMinutes: 0,
    breakExcessMinutes: 0,
    earlyLeaveMinutes: 0,
    ...overrides,
  };
}

function leave(overrides: Partial<AttendanceCalendarDayLeave> = {}): AttendanceCalendarDayLeave {
  return {
    id: 'l-1',
    number: 'PER-2026-000001',
    type: 'early_leave',
    typeLabel: 'Salida anticipada autorizada',
    scope: 'hours',
    withPay: true,
    reason: null,
    waivedLateMinutes: null,
    waivedEarlyLeaveMinutes: null,
    waivedBreakExcessMinutes: null,
    ...overrides,
  };
}

const kinds = (segments: { kind: string }[]) => segments.map((segment) => segment.kind);
const widths = (segments: { percent: number }[]) =>
  Math.round(segments.reduce((sum, segment) => sum + segment.percent, 0));

describe('jornada que le toca', () => {
  it('es su horario de ese día menos la comida', () => {
    expect(scheduledWorkMinutes(day())).toBe(510);
    expect(
      scheduledWorkMinutes(
        day({ expectedCheckIn: '09:00', expectedCheckOut: '14:00', scheduleBreakMinutes: 0 }),
      ),
    ).toBe(300);
  });

  it('sin dato de comida cuenta el horario completo', () => {
    expect(scheduledWorkMinutes(day({ scheduleBreakMinutes: null }))).toBe(570);
  });

  it('un turno que cruza la medianoche se mide hacia el día siguiente', () => {
    expect(
      scheduledWorkMinutes(
        day({ expectedCheckIn: '22:00', expectedCheckOut: '06:00', scheduleBreakMinutes: 30 }),
      ),
    ).toBe(450);
  });

  it('no hay jornada sin horario ese día', () => {
    expect(scheduledWorkMinutes(day({ expectedCheckIn: null, expectedCheckOut: null }))).toBeNull();
    expect(scheduledWorkMinutes(day({ expectedCheckIn: 'x', expectedCheckOut: '18:30' }))).toBeNull();
  });
});

describe('barra de la jornada', () => {
  it('jornada exacta: un solo tramo', () => {
    const progress = dayWorkProgress(day());
    expect(progress).toMatchObject({
      requiredMinutes: 510,
      workedMinutes: 510,
      extraMinutes: 0,
      permitMinutes: 0,
      missingMinutes: 0,
      pendingMinutes: 0,
      open: false,
      percent: 100,
    });
    expect(kinds(progress!.segments)).toEqual(['worked']);
    expect(workHeadline(progress!)).toBe('Jornada completa');
    expect(workLegend(progress!)).toEqual([
      { kind: 'worked', label: 'Jornada completa', value: '8 h 30 min' },
    ]);
  });

  it('trabajó de más: la jornada completa y lo de más aparte', () => {
    // El caso de la captura: 08:49 a 18:33 con 47 min de comida = 8 h 57 min.
    const progress = dayWorkProgress(day({ hoursWorked: 8.95, breakMinutes: 47 }))!;
    expect(progress.workedMinutes).toBe(537);
    expect(progress.extraMinutes).toBe(27);
    expect(progress.percent).toBe(105);
    expect(kinds(progress.segments)).toEqual(['worked', 'extra']);
    expect(widths(progress.segments)).toBe(100);
    expect(workHeadline(progress)).toBe('27 min de más');
    expect(workLegend(progress)).toEqual([
      { kind: 'worked', label: 'Jornada completa', value: '8 h 30 min' },
      { kind: 'extra', label: 'De más', value: '27 min' },
    ]);
    expect(workAriaLabel(progress)).toBe('Jornada: 8 h 57 min de 8 h 30 min. 27 min de más');
  });

  it('le faltó tiempo y no tiene permiso', () => {
    const progress = dayWorkProgress(
      day({ checkOutTime: '17:50', hoursWorked: 7.83, earlyLeaveMinutes: 40 }),
    )!;
    expect(progress.workedMinutes).toBe(470);
    expect(progress.missingMinutes).toBe(40);
    expect(progress.permitMinutes).toBe(0);
    expect(kinds(progress.segments)).toEqual(['worked', 'missing']);
    expect(workHeadline(progress)).toBe('Le faltaron 40 min');
    expect(workLegend(progress)[0]).toEqual({ kind: 'worked', label: 'Trabajó', value: '7 h 50 min' });
  });

  it('salió antes con permiso: lo que faltó lo cubre el permiso', () => {
    // Salió a las 15:00 para ir al Seguro: 5 h trabajadas, 3 h 30 min perdonadas.
    const progress = dayWorkProgress(
      day({
        checkOutTime: '15:00',
        breakOutTime: null,
        breakInTime: null,
        breakMinutes: null,
        hoursWorked: 5,
        earlyLeaveMinutes: null,
        leave: leave({ waivedEarlyLeaveMinutes: 210 }),
      }),
    )!;
    expect(progress.permitMinutes).toBe(210);
    expect(progress.missingMinutes).toBe(0);
    expect(kinds(progress.segments)).toEqual(['worked', 'permit']);
    expect(widths(progress.segments)).toBe(100);
    expect(workHeadline(progress)).toBe('Completa con su permiso');
    expect(workAriaLabel(progress)).toContain('3 h 30 min con permiso');
  });

  it('el permiso cubre solo lo que perdonó: el resto sigue faltando', () => {
    const progress = dayWorkProgress(
      day({
        checkInTime: '09:30',
        checkOutTime: '18:10',
        hoursWorked: 7.67,
        earlyLeaveMinutes: 20,
        leave: leave({ type: 'late_arrival', waivedLateMinutes: 30 }),
      }),
    )!;
    expect(progress.workedMinutes).toBe(460);
    expect(progress.permitMinutes).toBe(30);
    expect(progress.missingMinutes).toBe(20);
    expect(kinds(progress.segments)).toEqual(['worked', 'permit', 'missing']);
    expect(workHeadline(progress)).toBe('Le faltaron 20 min fuera del permiso');
  });

  it('jornada continua con permiso: cumplió sus horas, la barra va completa', () => {
    // No tomó comida y salió una hora antes: 09:00 a 17:30 = 8 h 30 min.
    const progress = dayWorkProgress(
      day({
        breakOutTime: null,
        breakInTime: null,
        breakMinutes: null,
        checkOutTime: '17:30',
        hoursWorked: 8.5,
        earlyLeaveMinutes: null,
        leave: leave({ type: 'continuous_shift', waivedEarlyLeaveMinutes: 60 }),
      }),
    )!;
    expect(progress.permitMinutes).toBe(0);
    expect(kinds(progress.segments)).toEqual(['worked']);
    expect(workHeadline(progress)).toBe('Jornada completa');
  });

  it('día sin cerrar: lo que falta está sin registrar, no es una falta', () => {
    const progress = dayWorkProgress(
      day({ checkOutTime: null, openShift: true, hoursWorked: 5, status: 'in_progress' }),
    )!;
    expect(progress.open).toBe(true);
    expect(progress.pendingMinutes).toBe(210);
    expect(progress.missingMinutes).toBe(0);
    expect(kinds(progress.segments)).toEqual(['worked', 'pending']);
    expect(workHeadline(progress)).toBe('Día sin cerrar');
    expect(workLegend(progress)).toEqual([
      { kind: 'worked', label: 'Registrado', value: '5 h' },
      { kind: 'pending', label: 'Sin registrar', value: '3 h 30 min' },
    ]);
  });

  it('no hay barra sin checadas, sin horas cerradas o sin horario', () => {
    expect(dayWorkProgress(day({ eventsCount: 0 }))).toBeNull();
    expect(dayWorkProgress(day({ hoursWorked: null }))).toBeNull();
    expect(dayWorkProgress(day({ expectedCheckIn: null, expectedCheckOut: null }))).toBeNull();
  });
});

describe('minutos que perdonó el permiso', () => {
  it('suma retardo, tiempo fuera y salida anticipada', () => {
    expect(waivedMinutes(day())).toBe(0);
    expect(
      waivedMinutes(
        day({
          leave: leave({
            waivedLateMinutes: 10,
            waivedBreakExcessMinutes: 15,
            waivedEarlyLeaveMinutes: 20,
          }),
        }),
      ),
    ).toBe(45);
  });
});

describe('barra de la comida', () => {
  it('tomó menos de su tiempo: le sobró', () => {
    const progress = dayLunchProgress(day({ breakMinutes: 47 }))!;
    expect(progress).toMatchObject({
      allowedMinutes: 60,
      takenMinutes: 47,
      unusedMinutes: 13,
      overMinutes: 0,
      registered: true,
    });
    expect(kinds(progress.segments)).toEqual(['taken', 'unused']);
    expect(widths(progress.segments)).toBe(100);
    expect(lunchHeadline(progress)).toBe('Le sobraron 13 min');
    expect(lunchLegend(progress)).toEqual([]);
    expect(lunchAriaLabel(progress)).toBe('Comida: 47 min de 60 min. Le sobraron 13 min');
  });

  it('comida exacta', () => {
    const progress = dayLunchProgress(day())!;
    expect(kinds(progress.segments)).toEqual(['taken']);
    expect(lunchHeadline(progress)).toBe('Tomó su comida completa');
  });

  it('se pasó y cuenta como comida excedida', () => {
    const progress = dayLunchProgress(day({ breakMinutes: 85, breakExcessMinutes: 15 }))!;
    expect(progress.overMinutes).toBe(25);
    expect(progress.overCountedMinutes).toBe(15);
    // Lo que el servidor no cuenta ni perdonó un permiso es la tolerancia del horario.
    expect(progress.overToleratedMinutes).toBe(10);
    expect(kinds(progress.segments)).toEqual(['taken', 'tolerated', 'counted']);
    expect(widths(progress.segments)).toBe(100);
    expect(lunchHeadline(progress)).toBe('Se pasó 25 min');
    expect(lunchLegend(progress)).toEqual([
      { kind: 'taken', label: 'Tomó', value: '60 min' },
      { kind: 'tolerated', label: 'Se pasó, dentro de la tolerancia', value: '10 min' },
      { kind: 'counted', label: 'Se pasó', value: '15 min' },
    ]);
  });

  it('se pasó con permiso: lo perdonado no cuenta', () => {
    const progress = dayLunchProgress(
      day({
        breakMinutes: 100,
        breakExcessMinutes: null,
        leave: leave({ type: 'mid_day_exit', waivedBreakExcessMinutes: 30 }),
      }),
    )!;
    expect(progress.overMinutes).toBe(40);
    expect(progress.overWaivedMinutes).toBe(30);
    expect(progress.overCountedMinutes).toBe(0);
    expect(progress.overToleratedMinutes).toBe(10);
    expect(kinds(progress.segments)).toEqual(['taken', 'tolerated', 'waived']);
  });

  it('no registró comida', () => {
    const progress = dayLunchProgress(
      day({ breakOutTime: null, breakInTime: null, breakMinutes: null }),
    )!;
    expect(progress.registered).toBe(false);
    expect(progress.takenMinutes).toBe(0);
    expect(kinds(progress.segments)).toEqual(['unused']);
    expect(lunchHeadline(progress)).toBe('No registró comida');
  });

  it('salió a comer y no ha regresado', () => {
    const progress = dayLunchProgress(day({ breakInTime: null, breakMinutes: null }))!;
    expect(progress.unfinished).toBe(true);
    expect(lunchHeadline(progress)).toBe('Salió a comer y no ha registrado su regreso');
  });

  it('horario sin comida: solo hay barra si de todos modos salió', () => {
    const saturday = { expectedCheckOut: '14:00', scheduleBreakMinutes: 0 };
    expect(
      dayLunchProgress(
        day({ ...saturday, breakOutTime: null, breakInTime: null, breakMinutes: null }),
      ),
    ).toBeNull();
    const progress = dayLunchProgress(day({ ...saturday, breakMinutes: 20, breakExcessMinutes: 20 }))!;
    expect(progress.overMinutes).toBe(20);
    expect(kinds(progress.segments)).toEqual(['counted']);
    expect(lunchHeadline(progress)).toBe('Su horario de ese día no lleva comida');
  });

  it('no hay barra sin checadas o sin horario', () => {
    expect(dayLunchProgress(day({ eventsCount: 0 }))).toBeNull();
    expect(dayLunchProgress(day({ scheduleBreakMinutes: null }))).toBeNull();
  });
});

describe('semáforo del día: cuánto de su jornada cubrió', () => {
  /** Sábado de 09:00 a 14:00, sin comida (5 h de jornada). */
  const saturday = {
    expectedCheckIn: '09:00',
    expectedCheckOut: '14:00',
    scheduleBreakMinutes: 0,
    breakOutTime: null,
    breakInTime: null,
    breakMinutes: null,
    eventsCount: 2,
  };

  it('los cortes: verde desde 95 %, amarillo desde 80 % y rojo por debajo', () => {
    expect(FULFILLMENT_CUTS).toEqual({ full: 95, partial: 80 });
    expect(fulfillmentLevel(112)).toBe('full');
    expect(fulfillmentLevel(95)).toBe('full');
    expect(fulfillmentLevel(94)).toBe('partial');
    expect(fulfillmentLevel(80)).toBe('partial');
    expect(fulfillmentLevel(79)).toBe('short');
    expect(fulfillmentLevel(0)).toBe('short');
  });

  it('un retardo repuesto saliendo más tarde queda en verde, y se sigue diciendo', () => {
    // Entró 09:25 y salió 18:55: sus 8 h 30 min completas.
    const fulfillment = dayFulfillment(
      day({
        status: 'late',
        lateMinutes: 15,
        checkInTime: '09:25',
        checkOutTime: '18:55',
        hoursWorked: 8.5,
      }),
    )!;
    expect(fulfillment).toMatchObject({
      level: 'full',
      percent: 100,
      late: true,
      lateMinutes: 15,
      missingMinutes: 0,
    });
  });

  it('un retardo repuesto acortando la comida, también', () => {
    // Entró 09:20, comió 40 min y salió a su hora: 280 + 230 = 510 min.
    const fulfillment = dayFulfillment(
      day({
        status: 'late',
        lateMinutes: 10,
        checkInTime: '09:20',
        breakInTime: '14:40',
        breakMinutes: 40,
        hoursWorked: 8.5,
      }),
    )!;
    expect(fulfillment.level).toBe('full');
    expect(fulfillment.percent).toBe(100);
    expect(fulfillment.late).toBe(true);
  });

  it('el día de una persona puntual, con las tolerancias del horario, va en verde', () => {
    // 09:10 a 18:42 con 71 min de comida: 501 de 510 min.
    const fulfillment = dayFulfillment(
      day({ checkInTime: '09:10', checkOutTime: '18:42', breakMinutes: 71, hoursWorked: 8.35 }),
    )!;
    expect(fulfillment).toMatchObject({ level: 'full', percent: 98, late: false, lateMinutes: 0 });
  });

  it('llegar a tiempo ya no basta: con la jornada corta no sale en verde', () => {
    expect(dayFulfillment(day({ hoursWorked: 7.5 }))).toMatchObject({
      level: 'partial',
      percent: 88,
      missingMinutes: 60,
    });
    expect(dayFulfillment(day({ hoursWorked: 6 }))).toMatchObject({
      level: 'short',
      percent: 71,
      missingMinutes: 150,
    });
  });

  it('el color sigue al porcentaje ya redondeado, que es el que se enseña', () => {
    // Sábado: 284 de 300 min = 94.67 % → se lee 95 % y va en verde.
    expect(dayFulfillment(day({ ...saturday, hoursWorked: 4.73 }))).toMatchObject({
      level: 'full',
      percent: 95,
    });
    // 481 de 510 min = 94.3 % → se lee 94 % y va en amarillo.
    expect(dayFulfillment(day({ hoursWorked: 8.02 }))).toMatchObject({
      level: 'partial',
      percent: 94,
    });
  });

  it('lo que cubre un permiso de horario cuenta como cubierto', () => {
    // Permiso para salir 2 h antes: trabajó 6 h 30 min y el permiso cubre el resto.
    expect(
      dayFulfillment(
        day({
          checkOutTime: '16:30',
          hoursWorked: 6.5,
          leave: leave({ waivedEarlyLeaveMinutes: 120 }),
        }),
      ),
    ).toMatchObject({ level: 'full', percent: 100, permitMinutes: 120, missingMinutes: 0 });
    // El permiso era de 1 h y se fue 2 h antes: la otra hora sí le falta.
    expect(
      dayFulfillment(
        day({
          checkOutTime: '16:30',
          hoursWorked: 6.5,
          leave: leave({ waivedEarlyLeaveMinutes: 60 }),
        }),
      ),
    ).toMatchObject({ level: 'partial', percent: 88, permitMinutes: 60, missingMinutes: 60 });
  });

  it('solo se mide un día trabajado contra un horario y ya cerrado', () => {
    expect(
      dayFulfillment(day({ status: 'absent', eventsCount: 0, hoursWorked: null })),
    ).toBeNull();
    expect(dayFulfillment(day({ status: 'vacation' }))).toBeNull();
    expect(
      dayFulfillment(day({ status: 'incomplete', checkOutTime: null, openShift: true })),
    ).toBeNull();
    expect(
      dayFulfillment(day({ status: 'in_progress', checkOutTime: null, openShift: true })),
    ).toBeNull();
    expect(
      dayFulfillment(
        day({ status: 'no_schedule', expectedCheckIn: null, expectedCheckOut: null }),
      ),
    ).toBeNull();
    // A tiempo, pero su última checada no es la salida: el día sigue abierto.
    expect(dayFulfillment(day({ openShift: true }))).toBeNull();
  });

  it('avisa cuando no registró comida y todo el día cuenta como trabajado', () => {
    // 09:00 a 18:30 sin checar la comida: 9 h 30 min contra 8 h 30 min.
    const noLunch = { breakOutTime: null, breakInTime: null, breakMinutes: null };
    const fulfillment = dayFulfillment(day({ ...noLunch, eventsCount: 2, hoursWorked: 9.5 }))!;
    expect(fulfillment.percent).toBe(112);
    expect(fulfillment.lunchNotRegistered).toBe(true);
    // Con su comida registrada no hay nada que avisar.
    expect(dayFulfillment(day())!.lunchNotRegistered).toBe(false);
    // Su horario de ese día no lleva comida.
    expect(dayFulfillment(day({ ...saturday, hoursWorked: 5 }))!.lunchNotRegistered).toBe(false);
    // Registró la comida cerrando y abriendo el día: sus horas ya no la incluyen.
    expect(dayFulfillment(day({ ...noLunch, hoursWorked: 8.5 }))!.lunchNotRegistered).toBe(false);
    // Con permiso de jornada continua lo esperado es no salir a comer.
    expect(
      dayFulfillment(
        day({
          ...noLunch,
          eventsCount: 2,
          checkInTime: '09:10',
          checkOutTime: '17:50',
          hoursWorked: 8.67,
          leave: leave({ type: 'continuous_shift', waivedEarlyLeaveMinutes: 40 }),
        }),
      ),
    ).toMatchObject({ level: 'full', percent: 102, lunchNotRegistered: false });
  });

  it('avisa cuando salió a comer y no registró su regreso', () => {
    // 09:00, salida a comer 16:20 y salida 18:34: solo cuentan los 440 min hasta la comida.
    const fulfillment = dayFulfillment(
      day({
        eventsCount: 3,
        breakOutTime: '16:20',
        breakInTime: null,
        breakMinutes: null,
        checkOutTime: '18:34',
        hoursWorked: 7.33,
      }),
    )!;
    expect(fulfillment).toMatchObject({
      level: 'partial',
      percent: 86,
      lunchReturnMissing: true,
      lunchNotRegistered: false,
    });
    expect(dayFulfillment(day())!.lunchReturnMissing).toBe(false);
  });
});

describe('semáforo del mes', () => {
  it('cuenta los días de cada color y lo cubierto entre todos', () => {
    const month = monthFulfillment([
      day(), // 510 de 510
      day({ date: '2026-12-10', status: 'late', lateMinutes: 12, hoursWorked: 8.35 }), // 501
      day({ date: '2026-12-11', hoursWorked: 7.5 }), // 450
      day({ date: '2026-12-12', hoursWorked: 6 }), // 360
      // Lo que no se mide no entra en la cuenta.
      day({ date: '2026-12-14', status: 'absent', eventsCount: 0, hoursWorked: null }),
      day({ date: '2026-12-15', status: 'incomplete', checkOutTime: null, openShift: true }),
    ]);
    // 1,821 de 2,040 min.
    expect(month).toEqual({
      days: 4,
      full: 2,
      partial: 1,
      short: 1,
      percent: 89,
      level: 'partial',
    });
  });

  it('sin días medidos no hay porcentaje', () => {
    expect(monthFulfillment([])).toEqual({
      days: 0,
      full: 0,
      partial: 0,
      short: 0,
      percent: null,
      level: null,
    });
  });
});

describe('minutos en palabras', () => {
  it('horas y minutos como se leen', () => {
    expect(minutesLabel(537)).toBe('8 h 57 min');
    expect(minutesLabel(480)).toBe('8 h');
    expect(minutesLabel(47)).toBe('47 min');
    expect(minutesLabel(0)).toBe('0 min');
    expect(minutesLabel(-5)).toBe('0 min');
  });
});
