import { describe, expect, it } from 'vitest';
import type { AttendanceCalendarDay, LeaveType } from '@/types/hr';
import { dayWaivers, dateRangeLabel, dayAriaLabel, dayNotes, leaveSpanLabel } from './calendar';
import {
  initialLeaveForm,
  leaveDayCount,
  leaveEffects,
  leaveEffectsLabel,
  leaveFormError,
  leavePreview,
  suggestLeaveType,
  toCreateLeaveInput,
  type LeaveFormState,
} from './leaves';

/** Un día vacío del calendario; cada prueba cambia lo que le importa. */
function day(overrides: Partial<AttendanceCalendarDay> = {}): AttendanceCalendarDay {
  return {
    date: '2026-12-08',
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

function type(overrides: Partial<LeaveType> & Pick<LeaveType, 'code' | 'scope'>): LeaveType {
  return {
    label: overrides.code,
    description: '',
    withPay: true,
    waiveLate: false,
    waiveEarlyLeave: false,
    waiveBreak: false,
    customEffects: false,
    ...overrides,
  };
}

/** El catálogo como lo manda el API (solo lo que usan estas pruebas). */
const TYPES: LeaveType[] = [
  type({ code: 'late_arrival', scope: 'hours', waiveLate: true }),
  type({ code: 'late_makeup', scope: 'hours', waiveLate: true }),
  type({ code: 'early_leave', scope: 'hours', waiveEarlyLeave: true }),
  type({ code: 'continuous_shift', scope: 'hours', waiveEarlyLeave: true }),
  type({ code: 'mid_day_exit', scope: 'hours', waiveBreak: true }),
  type({ code: 'hours_other', scope: 'hours', customEffects: true }),
  type({ code: 'paid_leave', scope: 'day' }),
  type({ code: 'unpaid_leave', scope: 'day', withPay: false }),
];

const find = (code: string): LeaveType => TYPES.find((t) => t.code === code) as LeaveType;

function form(overrides: Partial<LeaveFormState> = {}): LeaveFormState {
  return {
    scope: 'hours',
    type: 'early_leave',
    startDate: '2026-12-08',
    endDate: '2026-12-08',
    withPay: true,
    waiveLate: false,
    waiveEarlyLeave: false,
    waiveBreak: false,
    reason: 'Cita en el Seguro',
    authorizedByName: '',
    ...overrides,
  };
}

describe('qué permiso se propone según el día', () => {
  it('sin checadas propone un permiso de día completo', () => {
    expect(suggestLeaveType(day({ status: 'absent' }))).toEqual({
      scope: 'day',
      type: 'paid_leave',
    });
    expect(suggestLeaveType(null)).toEqual({ scope: 'day', type: 'paid_leave' });
  });

  it('con retardo propone la llegada tarde autorizada', () => {
    const late = day({ status: 'late', eventsCount: 4, lateMinutes: 31, breakMinutes: 6 });
    expect(suggestLeaveType(late)).toEqual({ scope: 'hours', type: 'late_arrival' });
  });

  it('salió antes sin tomar comida: jornada continua', () => {
    const noLunch = day({
      status: 'on_time',
      eventsCount: 2,
      checkInTime: '09:10',
      checkOutTime: '17:50',
      earlyLeaveMinutes: 40,
    });
    expect(suggestLeaveType(noLunch)).toEqual({ scope: 'hours', type: 'continuous_shift' });
  });

  it('salió antes habiendo comido: salida anticipada', () => {
    const early = day({
      status: 'on_time',
      eventsCount: 4,
      breakMinutes: 55,
      earlyLeaveMinutes: 14,
    });
    expect(suggestLeaveType(early)).toEqual({ scope: 'hours', type: 'early_leave' });
  });

  it('comida larga: salida durante la jornada', () => {
    const longBreak = day({ status: 'on_time', eventsCount: 4, breakExcessMinutes: 25 });
    expect(suggestLeaveType(longBreak)).toEqual({ scope: 'hours', type: 'mid_day_exit' });
  });

  it('el formulario abre con el día, el tipo propuesto y el goce del tipo', () => {
    const opened = initialLeaveForm(day({ status: 'absent', date: '2026-12-04' }), '2026-12-09', TYPES);
    expect(opened).toMatchObject({
      scope: 'day',
      type: 'paid_leave',
      startDate: '2026-12-04',
      endDate: '2026-12-04',
      withPay: true,
    });
    // Sin día elegido abre en la fecha que se le pasa.
    expect(initialLeaveForm(null, '2026-12-09', TYPES).startDate).toBe('2026-12-09');
    // Si el catálogo no trae el tipo propuesto, queda sin elegir (no inventa uno).
    expect(initialLeaveForm(null, '2026-12-09', []).type).toBe('');
  });
});

describe('qué deja de contarse', () => {
  it('lo fija el tipo; en «otro ajuste» lo elige quien captura', () => {
    expect(leaveEffects(find('late_makeup'), form())).toEqual({
      waiveLate: true,
      waiveEarlyLeave: false,
      waiveBreak: false,
    });
    expect(
      leaveEffects(find('hours_other'), form({ waiveBreak: true, waiveEarlyLeave: true })),
    ).toEqual({ waiveLate: false, waiveEarlyLeave: true, waiveBreak: true });
    // Un permiso de día completo no perdona minutos.
    expect(leaveEffects(find('paid_leave'), form({ waiveLate: true }))).toEqual({
      waiveLate: false,
      waiveEarlyLeave: false,
      waiveBreak: false,
    });
  });

  it('anuncia los minutos reales del día', () => {
    const santiago = day({ eventsCount: 2, checkOutTime: '17:50', earlyLeaveMinutes: 40 });
    expect(leavePreview(leaveEffects(find('continuous_shift'), form()), santiago)).toEqual({
      lines: [{ label: 'Salida anticipada', value: '40 min' }],
      note: '',
    });
    const liliana = day({ eventsCount: 4, lateMinutes: 31, checkOutTime: '18:00' });
    expect(leavePreview(leaveEffects(find('late_makeup'), form()), liliana).lines).toEqual([
      { label: 'Retardo', value: '31 min' },
    ]);
  });

  it('dice cuando el permiso no cambia nada ese día', () => {
    const onTime = day({ eventsCount: 4, checkOutTime: '18:05' });
    const preview = leavePreview(leaveEffects(find('late_arrival'), form()), onTime);
    expect(preview.lines).toEqual([]);
    expect(preview.note).toContain('no tiene nada de eso por perdonar');
  });

  it('día sin checadas, día abierto, otro mes y sin efectos', () => {
    const effects = leaveEffects(find('early_leave'), form());
    expect(leavePreview(effects, day()).note).toContain('Todavía no hay checadas');
    expect(leavePreview(effects, day({ eventsCount: 1, checkInTime: '09:00' })).note).toContain(
      'Todavía no registra su salida',
    );
    expect(leavePreview(effects, null).note).toContain('no está en el mes');
    expect(leavePreview(leaveEffects(find('hours_other'), form()), day()).note).toBe(
      'Elige qué se le autoriza.',
    );
  });

  it('lo dice en una frase', () => {
    expect(leaveEffectsLabel({ waiveLate: true, waiveEarlyLeave: false, waiveBreak: false })).toBe(
      'No se cuenta el retardo',
    );
    expect(leaveEffectsLabel({ waiveLate: true, waiveEarlyLeave: true, waiveBreak: true })).toBe(
      'No se cuenta el retardo, el tiempo fuera ni la salida anticipada',
    );
    expect(leaveEffectsLabel({ waiveLate: false, waiveEarlyLeave: false, waiveBreak: false })).toBe(
      '',
    );
  });
});

describe('el formulario', () => {
  it('cuenta días naturales', () => {
    expect(leaveDayCount('2026-12-08', '2026-12-08')).toBe(1);
    expect(leaveDayCount('2026-12-28', '2027-01-03')).toBe(7);
    expect(leaveDayCount('2026-12-08', '2026-12-07')).toBe(0);
    expect(leaveDayCount('', '2026-12-07')).toBe(0);
  });

  it('pide lo que falta, en orden', () => {
    expect(leaveFormError(form(), null)).toBe('Elige el tipo de permiso.');
    expect(leaveFormError(form({ startDate: '' }), find('early_leave'))).toBe(
      'Elige la fecha del permiso.',
    );
    expect(
      leaveFormError(
        form({ scope: 'day', type: 'paid_leave', endDate: '2026-12-07' }),
        find('paid_leave'),
      ),
    ).toBe('La fecha final no puede ser anterior a la inicial.');
    expect(leaveFormError(form({ type: 'hours_other' }), find('hours_other'))).toContain(
      'Elige qué se le autoriza',
    );
    expect(leaveFormError(form({ reason: ' ok ' }), find('early_leave'))).toContain('motivo');
    expect(leaveFormError(form(), find('early_leave'))).toBeNull();
  });

  it('manda solo lo que aplica a un permiso de horario', () => {
    expect(
      toCreateLeaveInput(
        'emp-1',
        form({ reason: '  Cita en el Seguro  ', authorizedByName: ' Jefa de área ', withPay: false }),
        find('early_leave'),
      ),
    ).toEqual({
      employeeId: 'emp-1',
      type: 'early_leave',
      startDate: '2026-12-08',
      reason: 'Cita en el Seguro',
      authorizedByName: 'Jefa de área',
    });
  });

  it('en «otro ajuste» manda lo que se eligió', () => {
    expect(
      toCreateLeaveInput('emp-1', form({ type: 'hours_other', waiveLate: true }), find('hours_other')),
    ).toEqual({
      employeeId: 'emp-1',
      type: 'hours_other',
      startDate: '2026-12-08',
      reason: 'Cita en el Seguro',
      waiveLate: true,
      waiveEarlyLeave: false,
      waiveBreak: false,
    });
  });

  it('en día completo manda el rango y el goce de sueldo', () => {
    expect(
      toCreateLeaveInput(
        'emp-1',
        form({ scope: 'day', type: 'unpaid_leave', endDate: '2026-12-10', withPay: false }),
        find('unpaid_leave'),
      ),
    ).toEqual({
      employeeId: 'emp-1',
      type: 'unpaid_leave',
      startDate: '2026-12-08',
      endDate: '2026-12-10',
      withPay: false,
      reason: 'Cita en el Seguro',
    });
  });
});

describe('el permiso en el día del calendario', () => {
  const leave = {
    id: 'l-1',
    number: 'PER-2026-000001',
    type: 'late_makeup',
    typeLabel: 'Llegada tarde que repone',
    scope: 'hours' as const,
    withPay: true,
    reason: 'Repone con su comida',
    waivedLateMinutes: 31,
    waivedEarlyLeaveMinutes: null,
    waivedBreakExcessMinutes: null,
  };

  it('lista lo que perdonó', () => {
    expect(dayWaivers(day({ eventsCount: 4, status: 'on_time', leave }))).toEqual([
      { label: 'Retardo perdonado', value: '31 min' },
    ]);
    expect(dayWaivers(day())).toEqual([]);
  });

  it('el lector de pantalla dice que asistió con permiso', () => {
    expect(dayAriaLabel(day({ eventsCount: 4, status: 'on_time', leave }))).toContain(
      'con permiso: Llegada tarde que repone',
    );
  });

  it('avisa cuando el permiso y las checadas no cuadran', () => {
    const dayLeave = { ...leave, scope: 'day' as const, waivedLateMinutes: null };
    expect(dayNotes(day({ eventsCount: 2, status: 'on_time', leave: dayLeave }))).toContain(
      'Tenía un permiso de día completo y de todos modos registró checadas.',
    );
    expect(dayNotes(day({ status: 'absent', leave }))).toContain(
      'Tenía un permiso de horario para este día, pero no registró checadas.',
    );
  });

  it('escribe el rango de fechas', () => {
    expect(dateRangeLabel('2026-12-08', '2026-12-08')).toBe('08/12/2026');
    expect(dateRangeLabel('2026-12-08', '2026-12-10')).toBe('del 08/12/2026 al 10/12/2026');
  });

  it('solo dice el rango cuando el permiso es de varios días', () => {
    expect(leaveSpanLabel({ startDate: '2026-12-14', endDate: '2026-12-15' })).toBe(
      'del 14/12/2026 al 15/12/2026',
    );
    expect(leaveSpanLabel({ startDate: '2026-12-14', endDate: '2026-12-14' })).toBe('');
    // Un API anterior no manda las fechas.
    expect(leaveSpanLabel({})).toBe('');
  });
});
