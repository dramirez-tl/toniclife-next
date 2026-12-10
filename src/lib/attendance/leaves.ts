// leaves.ts - Reglas de pantalla de los permisos de RRHH sobre la asistencia.
//
// Pedido de Sistemas (9-dic-2026): que RRHH pueda dar permisos desde el
// calendario del expediente. Tres casos reales lo originan: quien no toma su
// comida para salir antes, quien pide salir antes para ir al Seguro y quien
// llega tarde y lo repone con su tiempo de comida.
//
// El servidor es quien valida y quien aplica el permiso al calendario; aquí
// vive solo lo que la pantalla necesita ANTES de guardar: qué tipo proponer
// según el día, qué va a dejar de contarse y si el formulario está completo.
// Todo es puro (sin React) para poder probarlo.

import type {
  AttendanceCalendarDay,
  CreateLeaveInput,
  LeaveScope,
  LeaveType,
} from '@/types/hr';

export interface LeaveFormState {
  scope: LeaveScope;
  /** Código del tipo; '' mientras no se elige. */
  type: string;
  /** 'YYYY-MM-DD'. En permisos de horario es el único día. */
  startDate: string;
  /** 'YYYY-MM-DD'. Solo permisos de día completo. */
  endDate: string;
  withPay: boolean;
  /** Solo «otro ajuste de horario»: lo elige quien captura. */
  waiveLate: boolean;
  waiveEarlyLeave: boolean;
  waiveBreak: boolean;
  reason: string;
  authorizedByName: string;
}

export interface LeaveEffects {
  waiveLate: boolean;
  waiveEarlyLeave: boolean;
  waiveBreak: boolean;
}

export const LEAVE_SCOPE_LABELS: Record<LeaveScope, string> = {
  hours: 'Ajuste de horario',
  day: 'Día completo',
};

export const LEAVE_SCOPE_HINTS: Record<LeaveScope, string> = {
  hours: 'Sí asiste: llega tarde, sale antes o sale un rato con permiso.',
  day: 'No asiste ese día o esos días, con permiso de RRHH.',
};

/** Mínimo de letras del motivo (el mismo que exige el servidor). */
export const LEAVE_REASON_MIN = 5;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * El tipo que se propone al abrir el formulario sobre un día: lo que ese día se
 * salió del horario dice qué permiso hace falta. Es solo una propuesta.
 */
export function suggestLeaveType(day: AttendanceCalendarDay | null): {
  scope: LeaveScope;
  type: string;
} {
  if (!day || day.eventsCount === 0) return { scope: 'day', type: 'paid_leave' };
  if ((day.lateMinutes ?? 0) > 0) return { scope: 'hours', type: 'late_arrival' };
  if ((day.earlyLeaveMinutes ?? 0) > 0) {
    // Sin comida registrada y salió antes: el caso de la jornada continua.
    const tookBreak = (day.breakMinutes ?? 0) > 0;
    return { scope: 'hours', type: tookBreak ? 'early_leave' : 'continuous_shift' };
  }
  if ((day.breakExcessMinutes ?? 0) > 0) return { scope: 'hours', type: 'mid_day_exit' };
  return { scope: 'hours', type: 'early_leave' };
}

/** El formulario como abre: sobre el día elegido (o sobre `date` si no hay día). */
export function initialLeaveForm(
  day: AttendanceCalendarDay | null,
  date: string,
  types: readonly LeaveType[],
): LeaveFormState {
  const suggestion = suggestLeaveType(day);
  const type = types.find((t) => t.code === suggestion.type && t.scope === suggestion.scope);
  const start = day?.date ?? date;
  return {
    scope: suggestion.scope,
    type: type?.code ?? '',
    startDate: start,
    endDate: start,
    withPay: type?.withPay ?? true,
    waiveLate: false,
    waiveEarlyLeave: false,
    waiveBreak: false,
    reason: '',
    authorizedByName: '',
  };
}

/** Lo que el permiso deja de contar: lo fija el tipo, salvo en «otro ajuste». */
export function leaveEffects(type: LeaveType | null, form: LeaveFormState): LeaveEffects {
  if (!type || type.scope !== 'hours') {
    return { waiveLate: false, waiveEarlyLeave: false, waiveBreak: false };
  }
  if (type.customEffects) {
    return {
      waiveLate: form.waiveLate,
      waiveEarlyLeave: form.waiveEarlyLeave,
      waiveBreak: form.waiveBreak,
    };
  }
  return {
    waiveLate: type.waiveLate,
    waiveEarlyLeave: type.waiveEarlyLeave,
    waiveBreak: type.waiveBreak,
  };
}

export interface LeavePreview {
  /** Lo que ese día dejará de contarse, con sus minutos reales. */
  lines: { label: string; value: string }[];
  /** Frase que explica el resultado cuando no hay renglones (o qué falta). */
  note: string;
}

/**
 * Qué cambia en el día al guardar un permiso de horario. `day` es el día del
 * calendario en esa fecha (null si no está a la vista: otro mes).
 */
export function leavePreview(
  effects: LeaveEffects,
  day: AttendanceCalendarDay | null,
): LeavePreview {
  if (!effects.waiveLate && !effects.waiveEarlyLeave && !effects.waiveBreak) {
    return { lines: [], note: 'Elige qué se le autoriza.' };
  }
  if (!day) {
    return {
      lines: [],
      note: 'Ese día no está en el mes que tienes a la vista. El permiso se aplicará a sus checadas de ese día.',
    };
  }
  if (day.eventsCount === 0) {
    return {
      lines: [],
      note: 'Todavía no hay checadas ese día. El permiso se aplicará en cuanto las registre.',
    };
  }
  const lines: { label: string; value: string }[] = [];
  if (effects.waiveLate && (day.lateMinutes ?? 0) > 0) {
    lines.push({ label: 'Retardo', value: `${day.lateMinutes} min` });
  }
  if (effects.waiveBreak && (day.breakExcessMinutes ?? 0) > 0) {
    lines.push({ label: 'Tiempo fuera de más', value: `${day.breakExcessMinutes} min` });
  }
  if (effects.waiveEarlyLeave && (day.earlyLeaveMinutes ?? 0) > 0) {
    lines.push({ label: 'Salida anticipada', value: `${day.earlyLeaveMinutes} min` });
  }
  if (lines.length > 0) return { lines, note: '' };
  // El día sigue abierto: la salida anticipada todavía no existe.
  if (effects.waiveEarlyLeave && !day.checkOutTime) {
    return {
      lines: [],
      note: 'Todavía no registra su salida. Cuando salga, la salida anticipada de ese día no se contará.',
    };
  }
  return {
    lines: [],
    note: 'Ese día no tiene nada de eso por perdonar: el permiso queda registrado, pero el día se lee igual.',
  };
}

/** Días naturales de un rango 'YYYY-MM-DD' (ambos incluidos); 0 si no es válido. */
export function leaveDayCount(startDate: string, endDate: string): number {
  if (!ISO_DATE.test(startDate) || !ISO_DATE.test(endDate) || endDate < startDate) return 0;
  const start = Date.UTC(
    Number(startDate.slice(0, 4)),
    Number(startDate.slice(5, 7)) - 1,
    Number(startDate.slice(8, 10)),
  );
  const end = Date.UTC(
    Number(endDate.slice(0, 4)),
    Number(endDate.slice(5, 7)) - 1,
    Number(endDate.slice(8, 10)),
  );
  return Math.round((end - start) / 86_400_000) + 1;
}

/** Lo primero que le falta al formulario, o null si ya se puede guardar. */
export function leaveFormError(form: LeaveFormState, type: LeaveType | null): string | null {
  if (!type) return 'Elige el tipo de permiso.';
  if (!ISO_DATE.test(form.startDate)) return 'Elige la fecha del permiso.';
  if (type.scope === 'day') {
    if (!ISO_DATE.test(form.endDate)) return 'Elige hasta qué día es el permiso.';
    if (form.endDate < form.startDate) return 'La fecha final no puede ser anterior a la inicial.';
  } else {
    const effects = leaveEffects(type, form);
    if (!effects.waiveLate && !effects.waiveEarlyLeave && !effects.waiveBreak) {
      return 'Elige qué se le autoriza: llegar tarde, salir antes o el tiempo fuera.';
    }
  }
  if (form.reason.trim().length < LEAVE_REASON_MIN) {
    return `Escribe el motivo del permiso (al menos ${LEAVE_REASON_MIN} letras).`;
  }
  return null;
}

/** Lo que se manda al servidor: solo lo que aplica a ese tipo de permiso. */
export function toCreateLeaveInput(
  employeeId: string,
  form: LeaveFormState,
  type: LeaveType,
): CreateLeaveInput {
  const input: CreateLeaveInput = {
    employeeId,
    type: type.code,
    startDate: form.startDate,
    reason: form.reason.trim(),
  };
  const authorizedByName = form.authorizedByName.trim();
  if (authorizedByName) input.authorizedByName = authorizedByName;
  if (type.scope === 'day') {
    input.endDate = form.endDate;
    input.withPay = form.withPay;
  } else if (type.customEffects) {
    input.waiveLate = form.waiveLate;
    input.waiveEarlyLeave = form.waiveEarlyLeave;
    input.waiveBreak = form.waiveBreak;
  }
  return input;
}

/** «No cuenta: retardo y salida anticipada», para listas y para el formato impreso. */
export function leaveEffectsLabel(effects: LeaveEffects): string {
  const parts: string[] = [];
  if (effects.waiveLate) parts.push('el retardo');
  if (effects.waiveBreak) parts.push('el tiempo fuera');
  if (effects.waiveEarlyLeave) parts.push('la salida anticipada');
  if (parts.length === 0) return '';
  const last = parts.pop() as string;
  return `No se cuenta ${parts.length > 0 ? `${parts.join(', ')} ni ${last}` : last}`;
}
