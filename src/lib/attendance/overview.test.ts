import { describe, expect, it } from 'vitest';
import type {
  AttendanceMonthOverview,
  AttendanceOverviewCell,
  AttendanceOverviewDay,
  AttendanceOverviewDayCounts,
  AttendanceOverviewEmployee,
} from '@/types/hr';
import {
  OVERVIEW_CELL_CODES,
  OVERVIEW_CODE_LEGEND,
  isOverviewSort,
  overviewCellTimes,
  overviewCellTitle,
  overviewDayAriaLabel,
  overviewDayGroups,
  overviewDayLines,
  overviewEmployeeName,
  overviewEmployeeNote,
  sortOverviewEmployees,
} from './overview';

const counts = (
  overrides: Partial<AttendanceOverviewDayCounts> = {},
): AttendanceOverviewDayCounts => ({
  attended: 0,
  onTime: 0,
  late: 0,
  incomplete: 0,
  inProgress: 0,
  noSchedule: 0,
  absent: 0,
  pending: 0,
  vacation: 0,
  ...overrides,
});

const day = (
  date: string,
  isoWeekday: number,
  overrides: Partial<AttendanceOverviewDayCounts> = {},
  holidayName: string | null = null,
): AttendanceOverviewDay => ({ date, isoWeekday, holidayName, counts: counts(overrides) });

function employee(
  id: string,
  name: string | null,
  days: AttendanceOverviewCell[],
  overrides: Partial<AttendanceOverviewEmployee> = {},
): AttendanceOverviewEmployee {
  return {
    employeeId: id,
    employeeNumber: `EMP-${id}`,
    noiNumber: null,
    employeeName: name,
    branchName: null,
    departmentName: 'Sistemas',
    scheduleCode: 'CORP-9-18',
    scheduleActive: true,
    timezone: null,
    trackedSince: '2026-12-01',
    summary: {
      attended: 0,
      onTime: 0,
      late: 0,
      incomplete: 0,
      noSchedule: 0,
      absent: 0,
      vacation: 0,
      lateMinutes: 0,
    },
    days,
    ...overrides,
  };
}

/** Un mes de dos días (martes 1 y miércoles 2 de diciembre de 2026). */
function overview(employees: AttendanceOverviewEmployee[]): AttendanceMonthOverview {
  return {
    branchId: null,
    month: '2026-12',
    from: '2026-12-01',
    to: '2026-12-31',
    today: '2026-12-02',
    days: [day('2026-12-01', 2), day('2026-12-02', 3)],
    employees,
    summary: {
      employees: employees.length,
      attended: 0,
      onTime: 0,
      late: 0,
      incomplete: 0,
      absent: 0,
      vacation: 0,
      lateMinutes: 0,
    },
    withoutSchedule: 0,
  };
}

describe('overviewEmployeeName', () => {
  it('usa el nombre y, si no hay, el número', () => {
    expect(overviewEmployeeName({ employeeName: ' Ana Pérez ', employeeNumber: 'E-1' })).toBe(
      'Ana Pérez',
    );
    expect(overviewEmployeeName({ employeeName: null, employeeNumber: 'E-1' })).toBe('E-1');
    expect(overviewEmployeeName({ employeeName: '  ', employeeNumber: 'E-1' })).toBe('E-1');
  });
});

describe('overviewDayLines', () => {
  it('un día sin nada no tiene renglones', () => {
    expect(overviewDayLines(day('2026-12-06', 7))).toEqual([]);
  });

  it('solo lo que hubo, en orden, con singular y plural', () => {
    const lines = overviewDayLines(
      day('2026-12-01', 2, {
        attended: 180,
        onTime: 168,
        late: 12,
        absent: 1,
        incomplete: 2,
        vacation: 3,
      }),
    );
    expect(lines.map((l) => `${l.count} ${l.label}`)).toEqual([
      '180 asistieron',
      '12 retardos',
      '1 falta',
      '2 incompletos',
      '3 de vacaciones',
    ]);
    expect(lines.map((l) => l.tone)).toEqual(['ok', 'late', 'absent', 'open', 'vacation']);
  });

  it('hoy: quien aún no checa va antes de los incompletos', () => {
    const lines = overviewDayLines(
      day('2026-12-02', 3, { attended: 1, inProgress: 1, pending: 4, late: 1 }),
    );
    expect(lines.map((l) => `${l.count} ${l.label}`)).toEqual([
      '1 asistió',
      '1 retardo',
      '4 sin checar',
    ]);
  });
});

describe('overviewDayAriaLabel', () => {
  it('dice el día, el festivo y las cuentas', () => {
    expect(
      overviewDayAriaLabel(day('2026-12-25', 5, { attended: 2 }, 'Navidad')),
    ).toBe('Viernes 25 de diciembre de 2026, Festivo: Navidad, 2 asistieron');
    expect(overviewDayAriaLabel(day('2026-12-06', 7))).toBe(
      'Domingo 6 de diciembre de 2026, sin registros',
    );
  });
});

describe('overviewCellTimes', () => {
  it('entrada y salida, una sola o ninguna', () => {
    expect(overviewCellTimes({ status: 'on_time', checkInTime: '08:55', checkOutTime: '18:05' })).toBe(
      '08:55 – 18:05',
    );
    expect(overviewCellTimes({ status: 'incomplete', checkInTime: '09:00' })).toBe('Entró 09:00');
    expect(overviewCellTimes({ status: 'incomplete', checkOutTime: '18:00' })).toBe('Salió 18:00');
    expect(overviewCellTimes({ status: 'absent' })).toBe('');
  });
});

describe('overviewDayGroups', () => {
  const data = overview([
    employee('1', 'Ana', [
      { status: 'on_time', checkInTime: '08:55', checkOutTime: '18:05' },
      { status: 'pending' },
    ]),
    employee('2', 'Beto', [
      { status: 'late', checkInTime: '09:25', checkOutTime: '18:00', lateMinutes: 15 },
      { status: 'in_progress', checkInTime: '08:58' },
    ]),
    employee('3', 'Caro', [{ status: 'absent' }, { status: 'vacation' }]),
    employee('4', 'Dani', [
      { status: 'late', checkInTime: '10:10', checkOutTime: '18:00', lateMinutes: 60 },
      { status: 'none', noneReason: 'future' },
    ]),
    employee('5', 'Eli', [
      { status: 'incomplete', checkInTime: '09:00' },
      { status: 'rest' },
    ]),
    employee('6', 'Fer', [
      { status: 'no_schedule', checkInTime: '09:00', checkOutTime: '18:41' },
      { status: 'holiday' },
    ]),
  ]);

  it('agrupa de lo que más urge a lo que menos, sin grupos vacíos', () => {
    const groups = overviewDayGroups(data, '2026-12-01');
    expect(groups.map((g) => [g.status, g.label, g.people.length])).toEqual([
      ['absent', 'Falta', 1],
      ['late', 'Retardos', 2],
      ['incomplete', 'Incompleto', 1],
      ['on_time', 'A tiempo', 1],
      ['no_schedule', 'Asistió (sin horario)', 1],
    ]);
    expect(groups.map((g) => g.tone)).toEqual(['absent', 'late', 'open', 'ok', 'ok']);
  });

  it('los retardos van del mayor al menor y dicen la hora y los minutos', () => {
    const late = overviewDayGroups(data, '2026-12-01').find((g) => g.status === 'late');
    expect(late?.people.map((p) => [p.employee.employeeName, p.detail])).toEqual([
      ['Dani', 'Entró 10:10 · 60 min tarde'],
      ['Beto', 'Entró 09:25 · 15 min tarde'],
    ]);
  });

  it('el detalle de cada persona según su día', () => {
    const groups = overviewDayGroups(data, '2026-12-01');
    const detail = (status: string) =>
      groups.find((g) => g.status === status)?.people[0].detail;
    expect(detail('absent')).toBe('');
    expect(detail('incomplete')).toBe('Entró 09:00, sin salida');
    expect(detail('on_time')).toBe('08:55 – 18:05');
    expect(detail('no_schedule')).toBe('09:00 – 18:41');
  });

  it('hoy: sin checar, en curso y vacaciones; descanso, festivo y futuro no se listan', () => {
    const groups = overviewDayGroups(data, '2026-12-02');
    expect(groups.map((g) => [g.status, g.people.map((p) => p.employee.employeeName)])).toEqual([
      ['pending', ['Ana']],
      ['in_progress', ['Beto']],
      ['vacation', ['Caro']],
    ]);
    expect(groups[1].people[0].detail).toBe('Entró 08:58');
  });

  it('un día que no es del mes no trae nada', () => {
    expect(overviewDayGroups(data, '2027-01-01')).toEqual([]);
  });

  it('incompleto sin entrada', () => {
    const groups = overviewDayGroups(
      overview([employee('1', 'Ana', [{ status: 'incomplete', checkOutTime: '18:00' }])]),
      '2026-12-01',
    );
    expect(groups[0].people[0].detail).toBe('Salió 18:00, sin entrada');
  });
});

describe('letras del renglón', () => {
  it('cada estado tiene su letra y la leyenda las explica todas', () => {
    expect(OVERVIEW_CELL_CODES.on_time).toBe('A');
    expect(OVERVIEW_CELL_CODES.no_schedule).toBe('A');
    expect(OVERVIEW_CELL_CODES.late).toBe('R');
    expect(OVERVIEW_CELL_CODES.absent).toBe('F');
    expect(OVERVIEW_CELL_CODES.none).toBe('');
    const legendCodes = new Set(OVERVIEW_CODE_LEGEND.map((l) => l.code));
    for (const code of Object.values(OVERVIEW_CELL_CODES)) {
      if (code) expect(legendCodes.has(code)).toBe(true);
    }
  });

  it('la falta y el festivo no comparten letra', () => {
    expect(OVERVIEW_CELL_CODES.absent).not.toBe(OVERVIEW_CELL_CODES.holiday);
  });
});

describe('overviewCellTitle', () => {
  it('día, estado y horas', () => {
    expect(
      overviewCellTitle('2026-12-01', {
        status: 'late',
        checkInTime: '09:25',
        checkOutTime: '18:00',
        lateMinutes: 15,
      }),
    ).toBe('Martes 1 de diciembre de 2026 · Retardo de 15 min · 09:25 – 18:00');
    expect(overviewCellTitle('2026-12-01', { status: 'absent' })).toBe(
      'Martes 1 de diciembre de 2026 · Falta',
    );
    expect(
      overviewCellTitle('2026-12-01', { status: 'no_schedule', checkInTime: '09:00' }),
    ).toBe('Martes 1 de diciembre de 2026 · Asistió (sin horario) · Entró 09:00');
  });

  it('explica por qué un día no se califica; el futuro va solo con la fecha', () => {
    expect(overviewCellTitle('2026-12-01', { status: 'none', noneReason: 'before_tracking' })).toBe(
      'Martes 1 de diciembre de 2026 · Antes de su primera checada',
    );
    expect(overviewCellTitle('2026-12-01', { status: 'none', noneReason: 'no_schedule' })).toBe(
      'Martes 1 de diciembre de 2026 · Sin checadas (no tiene horario)',
    );
    expect(overviewCellTitle('2026-12-31', { status: 'none', noneReason: 'future' })).toBe(
      'Jueves 31 de diciembre de 2026',
    );
  });
});

describe('sortOverviewEmployees', () => {
  const withSummary = (id: string, name: string, absent: number, late: number, lateMinutes = 0) =>
    employee(id, name, [], {
      summary: {
        attended: 0,
        onTime: 0,
        late,
        incomplete: 0,
        noSchedule: 0,
        absent,
        vacation: 0,
        lateMinutes,
      },
    });
  const rows = [
    withSummary('1', 'Ana', 0, 2, 30),
    withSummary('2', 'Beto', 3, 0),
    withSummary('3', 'Caro', 3, 2, 90),
    withSummary('4', 'Dani', 1, 0),
  ];
  const names = (sorted: AttendanceOverviewEmployee[]) => sorted.map((e) => e.employeeName);

  it('por nombre deja el orden del servidor y no toca el arreglo original', () => {
    const sorted = sortOverviewEmployees(rows, 'name');
    expect(names(sorted)).toEqual(['Ana', 'Beto', 'Caro', 'Dani']);
    expect(sorted).not.toBe(rows);
  });

  it('por faltas: de más a menos; a igualdad, por nombre', () => {
    expect(names(sortOverviewEmployees(rows, 'absent'))).toEqual(['Beto', 'Caro', 'Dani', 'Ana']);
  });

  it('por retardos: de más a menos; desempatan los minutos', () => {
    expect(names(sortOverviewEmployees(rows, 'late'))).toEqual(['Caro', 'Ana', 'Beto', 'Dani']);
    expect(names(rows)).toEqual(['Ana', 'Beto', 'Caro', 'Dani']);
  });

  it('isOverviewSort', () => {
    expect(isOverviewSort('absent')).toBe(true);
    expect(isOverviewSort('otra')).toBe(false);
  });
});

describe('overviewEmployeeNote', () => {
  it('avisa sin horario o sin checadas; nada si su renglón se lee normal', () => {
    expect(overviewEmployeeNote(employee('1', 'Ana', [], { scheduleActive: false }))).toBe(
      'Sin horario: no se cuentan retardos ni faltas',
    );
    expect(overviewEmployeeNote(employee('1', 'Ana', [], { trackedSince: null }))).toBe(
      'Aún no tiene checadas',
    );
    expect(overviewEmployeeNote(employee('1', 'Ana', []))).toBe('');
  });
});

describe('permisos en el calendario general', () => {
  it('el día dice cuántos van con permiso, al final', () => {
    const lines = overviewDayLines(day('2026-12-01', 2, { attended: 3, vacation: 1, leave: 2 }));
    expect(lines.map((l) => `${l.count} ${l.label}`)).toEqual([
      '3 asistieron',
      '1 de vacaciones',
      '2 con permiso',
    ]);
    expect(lines[2]).toMatchObject({ key: 'leave', tone: 'leave' });
    // Un API anterior no manda la cuenta: no se rompe ni inventa el renglón.
    expect(overviewDayLines(day('2026-12-01', 2, { attended: 3 })).map((l) => l.key)).toEqual([
      'attended',
    ]);
  });

  it('el permiso de día completo tiene su letra y su grupo', () => {
    expect(OVERVIEW_CELL_CODES.leave).toBe('P');
    expect(OVERVIEW_CODE_LEGEND.find((item) => item.code === 'P')?.tone).toBe('leave');
    const groups = overviewDayGroups(
      overview([
        employee('1', 'Ana', [{ status: 'leave' }, { status: 'on_time' }]),
        employee('2', 'Beto', [{ status: 'absent' }, { status: 'on_time' }]),
      ]),
      '2026-12-01',
    );
    expect(groups.map((g) => g.status)).toEqual(['absent', 'leave']);
    expect(groups[1]).toMatchObject({ label: 'Con permiso', tone: 'leave' });
    expect(overviewCellTitle('2026-12-01', { status: 'leave' })).toContain('Permiso');
  });

  it('quien asistió con permiso de horario lo dice en su renglón', () => {
    const cell: AttendanceOverviewCell = {
      status: 'on_time',
      checkInTime: '09:31',
      checkOutTime: '18:02',
      permit: true,
    };
    const groups = overviewDayGroups(overview([employee('1', 'Ana', [cell, cell])]), '2026-12-01');
    expect(groups[0].people[0].detail).toBe('09:31 – 18:02 · con permiso');
    expect(overviewCellTitle('2026-12-01', cell)).toContain('Con permiso de horario');
    expect(overviewCellTitle('2026-12-01', { ...cell, permit: undefined })).not.toContain(
      'permiso',
    );
  });
});
