import { describe, expect, it } from 'vitest';
import type { AttendanceCalendarDay } from '@/types/hr';
import {
  CALENDAR_STATUS_TONES,
  calendarWeeks,
  dayAriaLabel,
  dayCellLabel,
  dayCellTitle,
  dayDeviations,
  dayHeadline,
  dayLateBadge,
  dayNotes,
  dayScheduleLabel,
  dayTimesLabel,
  dayTone,
  hoursLabel,
  longDayLabel,
  monthLabel,
  monthOf,
  plainDayLabel,
  shiftMonth,
} from './calendar';

/** Un día vacío del calendario; cada prueba cambia lo que le importa. */
function day(overrides: Partial<AttendanceCalendarDay> = {}): AttendanceCalendarDay {
  return {
    date: '2026-12-01',
    isoWeekday: 2,
    status: 'none',
    noneReason: null,
    workDay: true,
    holidayName: null,
    onVacation: false,
    vacationRequestNumber: null,
    eventsCount: 0,
    branchName: null,
    checkInTime: null,
    breakOutTime: null,
    breakInTime: null,
    checkOutTime: null,
    breakMinutes: null,
    hoursWorked: null,
    openShift: false,
    expectedCheckIn: null,
    expectedCheckOut: null,
    scheduleBreakMinutes: null,
    scheduleDayOverride: false,
    lateMinutes: null,
    breakExcessMinutes: null,
    earlyLeaveMinutes: null,
    ...overrides,
  };
}

/** Los días de un mes como los manda el API (solo lo que usa la cuadrícula). */
function monthDays(month: string, count: number, firstIsoWeekday: number) {
  return Array.from({ length: count }, (_, index) => ({
    date: `${month}-${String(index + 1).padStart(2, '0')}`,
    isoWeekday: ((firstIsoWeekday - 1 + index) % 7) + 1,
  }));
}

describe('meses', () => {
  it('saca el mes de una fecha y lo nombra', () => {
    expect(monthOf('2026-12-02')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('Diciembre 2026');
    expect(monthLabel('2027-01')).toBe('Enero 2027');
    // Algo que no es un mes se deja como viene, sin tronar.
    expect(monthLabel('2026-13')).toBe('2026-13');
  });

  it('avanza y retrocede cruzando el año', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', -1)).toBe('2026-11');
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
    expect(shiftMonth('2026-03', -15)).toBe('2024-12');
    expect(shiftMonth('2026-03', 22)).toBe('2028-01');
  });

  it('escribe el día completo, con su día de la semana', () => {
    expect(longDayLabel('2026-12-01')).toBe('Martes 1 de diciembre de 2026');
    expect(longDayLabel('2026-12-06')).toBe('Domingo 6 de diciembre de 2026');
    expect(longDayLabel('2026-12-25')).toBe('Viernes 25 de diciembre de 2026');
    expect(plainDayLabel('2026-12-01')).toBe('1 de diciembre de 2026');
    expect(longDayLabel('no es fecha')).toBe('no es fecha');
  });
});

describe('calendarWeeks', () => {
  it('diciembre 2026 empieza en martes: un hueco antes y tres al final', () => {
    const weeks = calendarWeeks(monthDays('2026-12', 31, 2));
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0][0]).toBeNull();
    expect(weeks[0][1]?.date).toBe('2026-12-01');
    // El domingo 6 cierra la primera semana.
    expect(weeks[0][6]?.date).toBe('2026-12-06');
    expect(weeks[4][3]?.date).toBe('2026-12-31');
    expect(weeks[4].slice(4)).toEqual([null, null, null]);
  });

  it('un mes que empieza en domingo ocupa seis semanas', () => {
    // Noviembre 2026: el día 1 es domingo.
    const weeks = calendarWeeks(monthDays('2026-11', 30, 7));
    expect(weeks).toHaveLength(6);
    expect(weeks[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(weeks[0][6]?.date).toBe('2026-11-01');
    expect(weeks[5][0]?.date).toBe('2026-11-30');
  });

  it('febrero de 28 días que empieza en lunes cabe en cuatro semanas exactas', () => {
    const weeks = calendarWeeks(monthDays('2027-02', 28, 1));
    expect(weeks).toHaveLength(4);
    expect(weeks.flat().every(Boolean)).toBe(true);
  });

  it('sin días no hay semanas', () => {
    expect(calendarWeeks([])).toEqual([]);
  });
});

describe('lo que se lee en cada día', () => {
  it('el retardo dice cuántos minutos', () => {
    expect(dayCellLabel(day({ status: 'late', lateMinutes: 15 }))).toBe('Retardo 15 min');
    expect(dayCellLabel(day({ status: 'late', lateMinutes: null }))).toBe('Retardo');
  });

  it('cada estado tiene su texto; el día sin calificar no dice nada', () => {
    expect(dayCellLabel(day({ status: 'on_time' }))).toBe('A tiempo');
    expect(dayCellLabel(day({ status: 'absent' }))).toBe('Falta');
    expect(dayCellLabel(day({ status: 'incomplete' }))).toBe('Incompleto');
    expect(dayCellLabel(day({ status: 'in_progress' }))).toBe('En curso');
    expect(dayCellLabel(day({ status: 'no_schedule' }))).toBe('Asistió');
    expect(dayCellLabel(day({ status: 'pending' }))).toBe('Sin checar');
    expect(dayCellLabel(day({ status: 'vacation' }))).toBe('Vacaciones');
    expect(dayCellLabel(day({ status: 'holiday', holidayName: 'Navidad' }))).toBe('Festivo');
    expect(dayCellLabel(day({ status: 'rest' }))).toBe('Descanso');
    expect(dayCellLabel(day({ status: 'none', noneReason: 'future' }))).toBe('');
  });

  it('quien checó sin horario se pinta como asistencia, no como falta ni retardo', () => {
    expect(CALENDAR_STATUS_TONES.no_schedule).toBe('ok');
    expect(CALENDAR_STATUS_TONES.on_time).toBe('ok');
    expect(CALENDAR_STATUS_TONES.absent).toBe('absent');
    expect(CALENDAR_STATUS_TONES.late).toBe('late');
  });

  it('las horas: entrada y salida, o lo que falte', () => {
    expect(dayTimesLabel(day())).toBe('');
    expect(
      dayTimesLabel(day({ eventsCount: 2, checkInTime: '09:00', checkOutTime: '18:41' })),
    ).toBe('09:00 – 18:41');
    expect(dayTimesLabel(day({ eventsCount: 1, checkInTime: '09:00' }))).toBe('Entró 09:00');
    expect(dayTimesLabel(day({ eventsCount: 1, checkOutTime: '18:41' }))).toBe('Salió 18:41');
    // Solo checó la comida: no hay entrada ni salida que mostrar.
    expect(dayTimesLabel(day({ eventsCount: 1, breakOutTime: '14:00' }))).toBe('1 checada');
    expect(
      dayTimesLabel(day({ eventsCount: 2, breakOutTime: '14:00', breakInTime: '15:00' })),
    ).toBe('2 checadas');
  });

  it('el lector de pantalla oye el día, su estado y sus horas', () => {
    expect(
      dayAriaLabel(
        day({
          status: 'late',
          lateMinutes: 15,
          eventsCount: 2,
          checkInTime: '09:25',
          checkOutTime: '18:30',
        }),
      ),
    ).toBe('Martes 1 de diciembre de 2026, Retardo 15 min, entrada 09:25, salida 18:30');
    expect(dayAriaLabel(day({ status: 'none', noneReason: 'future' }))).toBe(
      'Martes 1 de diciembre de 2026',
    );
    // Trabajó en festivo: el estado es el de sus checadas y el festivo se avisa aparte.
    expect(
      dayAriaLabel(
        day({ date: '2026-12-25', status: 'on_time', holidayName: 'Navidad', eventsCount: 2 }),
      ),
    ).toContain('Festivo: Navidad');
  });
});

describe('semáforo de la jornada en el calendario', () => {
  /** Un día trabajado y cerrado con horario 09:00 a 18:30 y 60 min de comida (8 h 30 min). */
  function workedDay(overrides: Partial<AttendanceCalendarDay> = {}): AttendanceCalendarDay {
    return day({
      status: 'on_time',
      eventsCount: 4,
      checkInTime: '09:00',
      breakOutTime: '14:00',
      breakInTime: '15:00',
      checkOutTime: '18:30',
      breakMinutes: 60,
      hoursWorked: 8.5,
      expectedCheckIn: '09:00',
      expectedCheckOut: '18:30',
      scheduleBreakMinutes: 60,
      lateMinutes: 0,
      breakExcessMinutes: 0,
      earlyLeaveMinutes: 0,
      ...overrides,
    });
  }

  /** Llegó 15 min tarde y salió 25 min después: jornada completa. */
  const lateRecovered = workedDay({
    status: 'late',
    lateMinutes: 15,
    checkInTime: '09:25',
    checkOutTime: '18:55',
  });

  it('el color sale de la jornada cubierta, no de la hora de llegada', () => {
    expect(dayTone(workedDay())).toBe('ok');
    // Retardo repuesto: verde.
    expect(dayTone(lateRecovered)).toBe('ok');
    // A tiempo, pero trabajó de menos: amarillo o rojo.
    expect(dayTone(workedDay({ hoursWorked: 7.5 }))).toBe('partial');
    expect(dayTone(workedDay({ hoursWorked: 6 }))).toBe('short');
  });

  it('lo que no se puede medir conserva el color de su estado', () => {
    expect(dayTone(day({ status: 'absent' }))).toBe('absent');
    expect(dayTone(day({ status: 'vacation' }))).toBe('vacation');
    expect(dayTone(day({ status: 'none', noneReason: 'future' }))).toBe('empty');
    // Día sin cerrar: no hay jornada que medir.
    expect(
      dayTone(workedDay({ status: 'incomplete', checkOutTime: null, openShift: true })),
    ).toBe('open');
    // Retardo en un día sin horario que mandar: se queda como retardo.
    expect(dayTone(day({ status: 'late', lateMinutes: 15 }))).toBe('late');
  });

  it('la celda dice el porcentaje y el detalle la frase completa', () => {
    expect(dayCellLabel(workedDay())).toBe('100 %');
    expect(dayCellLabel(workedDay({ hoursWorked: 8.35 }))).toBe('98 %');
    expect(dayHeadline(workedDay())).toBe('Jornada cumplida · 100 %');
    expect(dayHeadline(workedDay({ hoursWorked: 7.5 }))).toBe('Jornada casi cumplida · 88 %');
    expect(dayHeadline(workedDay({ hoursWorked: 6 }))).toBe('Jornada corta · 71 %');
    expect(dayHeadline(day({ status: 'absent' }))).toBe('Falta');
    expect(dayHeadline(day({ status: 'none', noneReason: 'future' }))).toBe('');
  });

  it('el retardo se sigue diciendo aunque el día vaya en verde', () => {
    expect(dayLateBadge(lateRecovered)).toBe('Retardo 15 min');
    expect(dayLateBadge(workedDay())).toBe('');
    // Sin medir, el retardo ya es el estado del día: no se repite.
    expect(dayLateBadge(day({ status: 'late', lateMinutes: 15 }))).toBe('');
    expect(dayCellTitle(lateRecovered)).toBe('Cubrió el 100 % de su jornada · Retardo de 15 min');
    expect(dayAriaLabel(lateRecovered)).toBe(
      'Martes 1 de diciembre de 2026, Jornada cumplida: cubrió el 100 % de su jornada, Retardo 15 min, entrada 09:25, salida 18:55',
    );
    expect(dayNotes(lateRecovered)).toEqual([
      'Llegó 15 min tarde, pero cubrió el 100 % de su jornada.',
    ]);
  });

  it('un retardo sin reponer dice cuánto cubrió', () => {
    // 470 de 510 min.
    expect(dayNotes(workedDay({ status: 'late', lateMinutes: 40, hoursWorked: 7.83 }))).toEqual([
      'Llegó 40 min tarde y cubrió el 92 % de su jornada.',
    ]);
  });

  it('dice cuando el permiso es lo que completa la jornada', () => {
    const withPermit = workedDay({
      status: 'late',
      lateMinutes: 15,
      checkOutTime: '16:30',
      hoursWorked: 6.5,
      leave: {
        id: 'l-1',
        number: 'PER-2026-000001',
        type: 'early_leave',
        typeLabel: 'Salida anticipada autorizada',
        scope: 'hours',
        withPay: true,
        reason: null,
        waivedLateMinutes: null,
        waivedEarlyLeaveMinutes: 120,
        waivedBreakExcessMinutes: null,
      },
    });
    expect(dayTone(withPermit)).toBe('ok');
    expect(dayNotes(withPermit)).toEqual([
      'Llegó 15 min tarde, pero cubrió el 100 % de su jornada (contando su permiso).',
    ]);
    expect(dayCellTitle(withPermit)).toBe(
      'Con permiso: Salida anticipada autorizada · Cubrió el 100 % de su jornada · Retardo de 15 min',
    );
  });

  it('avisa cuando no registró comida', () => {
    expect(
      dayNotes(
        workedDay({
          eventsCount: 2,
          breakOutTime: null,
          breakInTime: null,
          breakMinutes: null,
          hoursWorked: 9.5,
        }),
      ),
    ).toEqual([
      'No registró comida: todo el tiempo entre su entrada y su salida cuenta como trabajado.',
    ]);
  });

  it('avisa cuando salió a comer y no registró su regreso', () => {
    const day1 = workedDay({
      eventsCount: 3,
      breakOutTime: '16:20',
      breakInTime: null,
      breakMinutes: null,
      checkOutTime: '18:34',
      hoursWorked: 7.33,
    });
    expect(dayTone(day1)).toBe('partial');
    expect(dayNotes(day1)).toEqual([
      'Salió a comer y no registró su regreso: lo que trabajó después de esa salida no está contado.',
    ]);
  });

  it('el título del día: festivo, jornada o nada', () => {
    expect(dayCellTitle(day({ status: 'holiday', holidayName: 'Navidad' }))).toBe('Navidad');
    expect(dayCellTitle(workedDay())).toBe('Cubrió el 100 % de su jornada');
    expect(dayCellTitle(day())).toBeUndefined();
  });
});

describe('dayNotes — la explicación del día', () => {
  it('falta, pendiente, en curso e incompleto', () => {
    expect(dayNotes(day({ status: 'absent' }))).toEqual([
      'Le tocaba trabajar y no registró ninguna checada.',
    ]);
    expect(dayNotes(day({ status: 'pending' }))[0]).toContain('todavía no registra');
    expect(dayNotes(day({ status: 'in_progress', eventsCount: 1, checkInTime: '09:00' }))[0]).toContain(
      'en curso',
    );
    expect(
      dayNotes(day({ status: 'incomplete', eventsCount: 1, checkInTime: '09:00' })),
    ).toEqual(['El día quedó sin cerrar: falta registrar la salida.']);
    expect(
      dayNotes(day({ status: 'incomplete', eventsCount: 1, checkOutTime: '18:00' })),
    ).toEqual(['El día quedó incompleto: falta registrar la entrada.']);
  });

  it('explica por qué un día no se califica', () => {
    expect(dayNotes(day({ noneReason: 'before_tracking' }))[0]).toContain('primera checada');
    expect(dayNotes(day({ noneReason: 'no_schedule' }))[0]).toContain('No tiene horario');
    expect(dayNotes(day({ noneReason: 'not_employed' }))[0]).toContain('relación laboral');
    expect(dayNotes(day({ noneReason: 'after_tracking' }))[0]).toContain('última checada');
    expect(dayNotes(day({ noneReason: 'future' }))).toEqual(['Este día todavía no llega.']);
    expect(dayNotes(day())).toEqual([]);
  });

  it('festivo y vacaciones, trabajados o no', () => {
    expect(dayNotes(day({ status: 'holiday', holidayName: 'Navidad' }))).toEqual([
      'Día festivo: Navidad.',
    ]);
    expect(
      dayNotes(day({ status: 'on_time', eventsCount: 2, holidayName: 'Navidad' })),
    ).toEqual(['Trabajó en día festivo: Navidad.']);
    expect(
      dayNotes(day({ status: 'vacation', onVacation: true, vacationRequestNumber: 'VAC-2026-000007' })),
    ).toEqual(['Vacaciones aprobadas (VAC-2026-000007).']);
    expect(dayNotes(day({ status: 'vacation', onVacation: true }))).toEqual([
      'Vacaciones aprobadas.',
    ]);
    expect(
      dayNotes(day({ status: 'on_time', eventsCount: 2, onVacation: true }))[0],
    ).toContain('registró checadas');
  });

  it('avisa si trabajó en su día de descanso', () => {
    expect(dayNotes(day({ status: 'rest', workDay: false }))).toEqual([
      'Día de descanso según su horario.',
    ]);
    expect(dayNotes(day({ status: 'on_time', eventsCount: 2, workDay: false }))).toEqual([
      'En su horario este día es de descanso.',
    ]);
  });
});

describe('desviaciones, horas y horario del día', () => {
  it('solo lista lo que sí se salió del horario', () => {
    expect(dayDeviations(day({ lateMinutes: 0, breakExcessMinutes: 0, earlyLeaveMinutes: null }))).toEqual(
      [],
    );
    expect(
      dayDeviations(day({ lateMinutes: 15, breakExcessMinutes: 10, earlyLeaveMinutes: 20 })),
    ).toEqual([
      { label: 'Retardo', value: '15 min' },
      { label: 'Comida excedida', value: '10 min' },
      { label: 'Salida anticipada', value: '20 min' },
    ]);
  });

  it('las horas trabajadas se leen en horas y minutos', () => {
    expect(hoursLabel(9.68)).toBe('9 h 41 min');
    expect(hoursLabel(8)).toBe('8 h');
    expect(hoursLabel(0.5)).toBe('30 min');
    expect(hoursLabel(8.17)).toBe('8 h 10 min');
    expect(hoursLabel(null)).toBe('—');
    expect(hoursLabel(undefined)).toBe('—');
  });

  it('el horario del día, con o sin comida', () => {
    expect(dayScheduleLabel(day())).toBe('');
    expect(
      dayScheduleLabel(
        day({ expectedCheckIn: '09:00', expectedCheckOut: '18:30', scheduleBreakMinutes: 60 }),
      ),
    ).toBe('09:00 a 18:30, comida de 60 min');
    expect(
      dayScheduleLabel(
        day({ expectedCheckIn: '09:00', expectedCheckOut: '14:00', scheduleBreakMinutes: 0 }),
      ),
    ).toBe('09:00 a 14:00, sin comida');
  });
});
